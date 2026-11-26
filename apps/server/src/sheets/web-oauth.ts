import { createHash, randomBytes } from 'node:crypto'

const scope = 'https://www.googleapis.com/auth/spreadsheets'
export const grantSeconds = 10 * 60
const maxPending = 200

/** GoogleSheets 只需要目前可用的 bearer token。 */
export type SheetsAuth = { readonly bearerToken: string | undefined; token?: () => Promise<string> }

/** 雲端模式下每位老師的權杖容器；只存在程序記憶體。 */
export class WebTokenHolder implements SheetsAuth {
  private access?: { value: string; expires: number }

  get bearerToken() {
    return this.access && this.access.expires > Date.now() ? this.access.value : undefined
  }

  set(token: string, expiresIn: number) {
    this.access = { value: token, expires: Date.now() + expiresIn * 1000 }
  }
}

type PendingGrant = { verifier: string; teacherId: string; returnTo: string; expires: number }
export type GrantResult = { teacherId: string; returnTo: string; accessToken: string; expiresIn: number }

export class OAuthGrantError extends Error {
  readonly returnTo: string
  constructor(message: string, returnTo = '/teacher') {
    super(message)
    this.returnTo = returnTo
  }
}

/** 只接受站內老師頁路徑，避免開放式重新導向。 */
export function safeReturnTo(value: unknown) {
  return typeof value === 'string' && value.length <= 200 && /^\/teacher(?:\?[\w\-=&%.]*)?$/.test(value) ? value : '/teacher'
}

export function webOAuthConfig(env: Record<string, string | undefined>, origin: URL) {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? ''
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? ''
  if (!clientId || !clientSecret) return undefined
  return { clientId, clientSecret, redirectUri: new URL('/oauth/google/callback', origin).toString() }
}

/** Google OAuth「網頁應用程式」授權碼流程（PKCE＋一次性 state）。 */
export class WebOAuthFlow {
  private readonly pending = new Map<string, PendingGrant>()
  private readonly config: { clientId: string; clientSecret: string; redirectUri: string }
  private readonly fetchToken: typeof fetch
  private readonly now: () => number

  constructor(config: { clientId: string; clientSecret: string; redirectUri: string }, fetchToken: typeof fetch = fetch, now = Date.now) {
    this.config = config
    this.fetchToken = fetchToken
    this.now = now
  }

  private prune() {
    const now = this.now()
    for (const [state, grant] of this.pending) if (grant.expires <= now) this.pending.delete(state)
  }

  begin(teacherId: string, returnTo: unknown) {
    this.prune()
    if (this.pending.size >= maxPending) throw new OAuthGrantError('目前授權要求過多，請稍後再試')
    const verifier = randomBytes(32).toString('base64url')
    const state = randomBytes(32).toString('base64url')
    this.pending.set(state, { verifier, teacherId, returnTo: safeReturnTo(returnTo), expires: this.now() + grantSeconds * 1000 })
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      access_type: 'online',
      prompt: 'consent',
    }).toString()
    return url
  }

  async complete(state: unknown, code: unknown): Promise<GrantResult> {
    this.prune()
    const grant = typeof state === 'string' ? this.pending.get(state) : undefined
    if (!grant) throw new OAuthGrantError('Google 授權已過期或無效，請重新授權')
    this.pending.delete(state as string)
    if (typeof code !== 'string' || !code || code.length > 2048) {
      throw new OAuthGrantError('Google 授權已取消或未完成', grant.returnTo)
    }
    const token = await this.fetchToken('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        code,
        code_verifier: grant.verifier,
        redirect_uri: this.config.redirectUri,
        grant_type: 'authorization_code',
      }),
    }).then(async (response) => {
      if (!response.ok) throw new Error()
      return response.json() as Promise<{ access_token?: string; expires_in?: number }>
    }).catch(() => { throw new OAuthGrantError('Google 授權交換失敗，請重新授權', grant.returnTo) })
    if (!token.access_token || !token.expires_in || token.expires_in < 1) {
      throw new OAuthGrantError('Google 未回傳可用的權杖，請重新授權', grant.returnTo)
    }
    return { teacherId: grant.teacherId, returnTo: grant.returnTo, accessToken: token.access_token, expiresIn: token.expires_in }
  }
}
