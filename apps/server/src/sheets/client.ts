import { cellAddress, type Grid } from './import.ts'
import type { SheetsAuth } from './web-oauth.ts'

type Value = { stringValue?: string; numberValue?: number; boolValue?: boolean; formulaValue?: string }
type Sheet = {
  properties: { sheetId: number; title: string }
  merges?: { startRowIndex?: number; startColumnIndex?: number; endRowIndex: number; endColumnIndex: number }[]
  data?: { startRow?: number; startColumn?: number; rowData?: { values?: { userEnteredValue?: Value }[] }[] }[]
}

export class SheetsRequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export class GoogleSheets {
  private readonly allowed: Set<string>
  private readonly auth: SheetsAuth
  private readonly request: typeof fetch

  constructor(auth: SheetsAuth, allowed: string, request = fetch) {
    this.auth = auth
    this.request = request
    this.allowed = new Set(allowed.split(',').map((id) => id.trim()).filter(Boolean))
  }

  private async call(id: string, createUrl: (base: string) => string, init?: RequestInit) {
    // An empty allowlist means any spreadsheet the teacher's own Google authorization can open (e.g. a TA's test copy);
    // a configured list stays an extra restriction.
    if (!/^[\w-]{1,128}$/.test(id) || (this.allowed.size > 0 && !this.allowed.has(id))) {
      throw new SheetsRequestError(403, '這份試算表不在核准清單中')
    }
    // Service accounts refresh on demand; teacher OAuth only holds the current token.
    const token = this.auth.bearerToken ?? (this.auth.token ? await this.auth.token() : undefined)
    if (!token) throw new SheetsRequestError(401, '請先在老師電腦完成 Google 授權')
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${id}`
    let response: Response
    try {
      response = await this.request(createUrl(base), {
        ...init, headers: { ...init?.headers, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
      })
    } catch {
      throw new SheetsRequestError(503, '無法連線至 Google 試算表，請稍後查核')
    }
    if (response.status === 401) throw new SheetsRequestError(401, 'Google 授權已失效，請重新授權')
    if (response.status === 403) {
      const body = await response.json().catch(() => null) as {
        error?: { details?: { reason?: string }[]; errors?: { reason?: string }[] }
      } | null
      const reason = [
        ...(Array.isArray(body?.error?.details) ? body.error.details : []),
        ...(Array.isArray(body?.error?.errors) ? body.error.errors : []),
      ].map((item) => item?.reason)
      if (reason.includes('SERVICE_DISABLED') || reason.includes('accessNotConfigured')) {
        throw new SheetsRequestError(403, '此 OAuth 用戶端的 Google Cloud 專案尚未啟用 Google Sheets API')
      }
      if (reason.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') || reason.includes('insufficientPermissions')) {
        throw new SheetsRequestError(403, 'Google 授權範圍不足，請重新授權 Google 試算表權限')
      }
      throw new SheetsRequestError(403, 'Google 拒絕存取此試算表。請確認授權帳號能直接開啟這份表，並確認 OAuth 專案已啟用 Google Sheets API')
    }
    if (response.status === 404) throw new SheetsRequestError(404, '找不到指定的 Google 試算表')
    if (!response.ok) throw new SheetsRequestError(502, 'Google 試算表暫時無法完成操作')
    return response
  }

  /** Tab titles only (used for the service-account sharing rule). */
  async titles(id: string): Promise<string[]> {
    const response = await this.call(id, (base) => `${base}?fields=${encodeURIComponent('sheets(properties(title))')}`)
    const { sheets } = await response.json() as { sheets?: { properties?: { title?: string } }[] }
    return (sheets ?? []).map((sheet) => sheet.properties?.title).filter((title): title is string => typeof title === 'string')
  }

  async read(id: string, title: string): Promise<Grid> {
    const query = new URLSearchParams({
      ranges: `'${title.replaceAll("'", "''")}'`,
      fields: 'sheets(properties(sheetId,title),merges,data(startRow,startColumn,rowData(values(userEnteredValue))))',
      includeGridData: 'true',
    })
    const response = await this.call(id, (base) => `${base}?${query}`)
    const { sheets } = await response.json() as { sheets?: Sheet[] }
    const sheet = sheets?.find((item) => item.properties.title === title)
    if (!sheet) throw new SheetsRequestError(404, '找不到指定的工作表分頁')
    const cells: Grid['cells'] = {}
    const formulaCells: string[] = []
    for (const grid of sheet.data ?? []) {
      for (const [r, row] of (grid.rowData ?? []).entries()) {
        for (const [c, cell] of (row.values ?? []).entries()) {
          const value = cell.userEnteredValue
          const primitive = value?.formulaValue ?? value?.stringValue ?? value?.numberValue ?? value?.boolValue
          const address = cellAddress(r + (grid.startRow ?? 0), c + (grid.startColumn ?? 0))
          if (primitive !== undefined) cells[address] = primitive
          if (value?.formulaValue !== undefined) formulaCells.push(address)
        }
      }
    }
    const merges = (sheet.merges ?? []).map((range) => [
      cellAddress(range.startRowIndex ?? 0, range.startColumnIndex ?? 0),
      cellAddress(range.endRowIndex - 1, range.endColumnIndex - 1),
    ].join(':'))
    return { sheetId: sheet.properties.sheetId, cells, merges, formulaCells }
  }

  async clear(id: string, title: string, cell: string) {
    if (!/^[A-Z]+[1-9]\d*$/.test(cell)) throw new SheetsRequestError(400, '清除目標須為單一儲存格')
    const range = encodeURIComponent(`'${title.replaceAll("'", "''")}'!${cell}`)
    await this.call(id, (base) => `${base}/values/${range}:clear`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    })
  }

  async write(id: string, title: string, answers: { cell: string; value: string | number | boolean }[]) {
    if (answers.some(({ cell }) => !/^[A-Z]+[1-9]\d*$/.test(cell))) {
      throw new SheetsRequestError(400, '寫回目標不是有效的單一儲存格')
    }
    await this.call(id, (base) => `${base}/values:batchUpdate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: answers.map(({ cell, value }) => ({ range: `'${title.replaceAll("'", "''")}'!${cell}`, values: [[value]] })),
      }),
    })
  }
}
