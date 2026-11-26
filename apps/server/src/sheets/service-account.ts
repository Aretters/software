import { createSign } from 'node:crypto'
import { SheetsRequestError, type GoogleSheets } from './client.ts'
import type { SheetsAuth } from './web-oauth.ts'

/** Spreadsheet cells plus Drive sharing metadata (to confirm "anyone with the link: editor"). */
export const serviceScopes = ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive.metadata.readonly']
export const courseMarkerSheet = '課程設定'
export type ServiceAccountKey = { client_email: string; private_key: string; token_uri: string }

/** GOOGLE_SERVICE_ACCOUNT_JSON: the downloaded key file's JSON, or the same text base64-encoded. Empty means "not configured". */
export function parseServiceAccount(raw: string | undefined): ServiceAccountKey | undefined {
  const text = raw?.trim()
  if (!text) return undefined
  let value: Record<string, unknown>
  try {
    value = JSON.parse(text.startsWith('{') ? text : Buffer.from(text, 'base64').toString('utf8')) as Record<string, unknown>
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON 不是有效的 JSON')
  }
  if (value.type !== 'service_account' || typeof value.client_email !== 'string' || typeof value.private_key !== 'string') {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON 不是 Google 服務帳戶金鑰')
  }
  const tokenUri = typeof value.token_uri === 'string' && value.token_uri.startsWith('https://') ? value.token_uri : 'https://oauth2.googleapis.com/token'
  return { client_email: value.client_email, private_key: value.private_key, token_uri: tokenUri }
}

/** Cloud Sheets access through the server's service account (OpenSpec parity): independent of teacher logins and restarts. */
export class ServiceAccountAuth implements SheetsAuth {
  private access?: { value: string; expires: number }
  private pending?: Promise<string>
  readonly key: ServiceAccountKey
  private readonly request: typeof fetch
  private readonly now: () => number

  constructor(key: ServiceAccountKey, request: typeof fetch = fetch, now = () => Date.now()) {
    this.key = key
    this.request = request
    this.now = now
  }

  get email() { return this.key.client_email }

  get bearerToken() {
    return this.access && this.access.expires - 60_000 > this.now() ? this.access.value : undefined
  }

  /** A cached token, or a new one signed with the key (JWT bearer grant); concurrent callers share one request. */
  async token() {
    const current = this.bearerToken
    if (current) return current
    this.pending ??= this.fetchToken().finally(() => { this.pending = undefined })
    return this.pending
  }

  private async fetchToken() {
    const issued = Math.floor(this.now() / 1000)
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iss: this.key.client_email, scope: serviceScopes.join(' '), aud: this.key.token_uri, iat: issued, exp: issued + 3600 })}`
    let signature: string
    try {
      signature = createSign('RSA-SHA256').update(unsigned).sign(this.key.private_key).toString('base64url')
    } catch {
      throw new SheetsRequestError(502, '服務帳戶金鑰無法使用，請通知管理員檢查 GOOGLE_SERVICE_ACCOUNT_JSON')
    }
    let response: Response
    try {
      response = await this.request(this.key.token_uri, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      throw new SheetsRequestError(503, '伺服器無法連線 Google 取得服務帳戶授權，請稍後重試')
    }
    const body = await response.json().catch(() => null) as { access_token?: unknown; expires_in?: unknown } | null
    if (!response.ok || typeof body?.access_token !== 'string') {
      throw new SheetsRequestError(502, '伺服器無法取得 Sheets 服務帳戶授權，請通知管理員檢查金鑰')
    }
    const seconds = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600
    this.access = { value: body.access_token, expires: this.now() + seconds * 1000 }
    return body.access_token
  }
}

/** Drive permissions: true when the file is shared as "anyone with the link: editor". */
export async function linkEditable(auth: ServiceAccountAuth, spreadsheetId: string, request: typeof fetch = fetch) {
  let pageToken: string | undefined
  do {
    const query = new URLSearchParams({ supportsAllDrives: 'true', fields: 'nextPageToken,permissions(type,role)', ...(pageToken ? { pageToken } : {}) })
    let response: Response
    try {
      response = await request(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}/permissions?${query}`, {
        headers: { Authorization: `Bearer ${await auth.token()}` }, signal: AbortSignal.timeout(10_000),
      })
    } catch {
      throw new SheetsRequestError(503, '無法連線至 Google Drive 查驗共用權限，請稍後重試')
    }
    if ([400, 403, 404].includes(response.status)) {
      throw new SheetsRequestError(403, '無法查驗共用權限。請確認 Google Drive API 已啟用，並將副本設為「知道連結的任何人：編輯者」')
    }
    if (!response.ok) throw new SheetsRequestError(502, 'Google Drive 暫時無法查驗共用權限')
    const page = await response.json() as { permissions?: { type?: string; role?: string }[]; nextPageToken?: string }
    if (page.permissions?.some(p => p.type === 'anyone' && p.role === 'writer')) return true
    pageToken = page.nextPageToken
  } while (pageToken)
  return false
}

/**
 * Sharing rule before the service account reads or writes a teacher's sheet (same two ways as the OpenSpec group):
 * A — "anyone with the link: editor" (checked through Drive);
 * B — course activities only: shared privately with the service account and a 「課程設定」 tab whose A1 is the course code.
 * A 「課程設定」 tab that names another course (or any standalone activity) is refused.
 */
export async function assertSheetShared(auth: ServiceAccountAuth, sheets: GoogleSheets, spreadsheetId: string, courseCode: string | null, request: typeof fetch = fetch) {
  let titles: string[]
  try {
    titles = await sheets.titles(spreadsheetId)
  } catch (error) {
    if (error instanceof SheetsRequestError && (error.status === 403 || error.status === 404)) {
      throw new SheetsRequestError(403, `伺服器無法開啟這份試算表。請將副本設為「知道連結的任何人：編輯者」${courseCode ? `，或只分享給 ${auth.email} 並在「${courseMarkerSheet}」分頁 A1 填入課程代碼` : ''}`)
    }
    throw error
  }
  if (titles.includes(courseMarkerSheet)) {
    const marker = String((await sheets.read(spreadsheetId, courseMarkerSheet)).cells.A1 ?? '').trim()
    if (!courseCode || marker !== courseCode) throw new SheetsRequestError(403, `這份學習單的「${courseMarkerSheet}」課程代碼與目前課程不符`)
    return 'marked' as const
  }
  if (await linkEditable(auth, spreadsheetId, request)) return 'link' as const
  throw new SheetsRequestError(403, `請將副本的「一般存取權」設為「知道連結的任何人」，角色選「編輯者」，再重試${courseCode ? `（課程活動也可只分享給 ${auth.email}，並在「${courseMarkerSheet}」分頁 A1 填入課程代碼）` : ''}`)
}
