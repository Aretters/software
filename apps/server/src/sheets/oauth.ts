import { spawn } from 'node:child_process'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

const scope = 'https://www.googleapis.com/auth/spreadsheets'

function openBrowser(url: URL) {
  const windows = process.platform === 'win32'
  const executable = windows ? 'powershell.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const args = windows
    ? ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:CLASSROOM_OAUTH_URL -ErrorAction Stop']
    : [url.toString()]
  return new Promise<void>((resolve, reject) => {
    const browser = spawn(executable, args, {
      stdio: 'ignore',
      windowsHide: true,
      env: windows ? { ...process.env, CLASSROOM_OAUTH_URL: url.toString() } : process.env,
      timeout: 10_000,
    })
    browser.once('error', reject)
    browser.once('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error('系統未能開啟預設瀏覽器'))
    })
  })
}

export class DesktopSheetsOAuth {
  private access?: { value: string; expires: number }
  private running = false

  private readonly fetchToken: typeof fetch

  constructor(fetchToken: typeof fetch = fetch) {
    this.fetchToken = fetchToken
  }

  get bearerToken() {
    return this.access && this.access.expires > Date.now() ? this.access.value : undefined
  }

  async authorizeFromFile(path: string, launch = openBrowser, valid: () => Promise<boolean> = async () => true) {
    let config: unknown
    try { config = JSON.parse(await readFile(path, 'utf8')) }
    catch { throw new Error('找不到或無法讀取 OAuth JSON，請檢查 SHEETS_OAUTH_CLIENT_PATH') }
    await this.authorize(config, launch, valid)
  }

  async authorize(config: unknown, launch: (url: URL) => Promise<void>, valid: () => Promise<boolean> = async () => true) {
    const installed = (config as { installed?: { client_id?: unknown; client_secret?: unknown } } | null)?.installed
    if (typeof installed?.client_id !== 'string' || !installed.client_id ||
        typeof installed.client_secret !== 'string' || !installed.client_secret) {
      throw new Error('OAuth JSON 必須為 Google 電腦版應用程式設定')
    }
    if (this.running) throw new Error('Google 授權已在進行中')
    this.running = true
    const verifier = randomBytes(32).toString('base64url')
    const state = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    let finish!: (result: { code?: string; error?: string }) => void
    let used = false
    const result = new Promise<{ code?: string; error?: string }>((resolve) => { finish = resolve })
    const listener = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      if (request.method !== 'GET' || url.pathname !== '/oauth/callback' || used) {
        response.writeHead(404).end()
        return
      }
      used = true
      const receivedState = Buffer.from(url.searchParams.get('state') ?? '')
      const expectedState = Buffer.from(state)
      const validState = receivedState.length === expectedState.length && timingSafeEqual(receivedState, expectedState)
      const code = url.searchParams.get('code')
      const error = validState ? 'Google 授權已取消或未完成' : 'Google OAuth 回呼驗證失敗'
      response.writeHead(validState && code ? 200 : 400, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      }).end(validState && code ? '已收到授權，請返回搶答系統。' : '授權未完成，請回到搶答系統重試。')
      finish(validState && code ? { code } : { error })
    })
    const applies = setTimeout(() => finish({ error: 'Google 授權逾時，請重試' }), 120_000)
    try {
      await new Promise<void>((resolve, reject) => {
        listener.once('error', reject)
        listener.listen(0, '127.0.0.1', resolve)
      })
      const redirectUri = `http://127.0.0.1:${(listener.address() as AddressInfo).port}/oauth/callback`
      const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      authorization.search = new URLSearchParams({
        client_id: installed.client_id, redirect_uri: redirectUri, response_type: 'code',
        scope, state, code_challenge: challenge, code_challenge_method: 'S256',
      }).toString()
      try { await launch(authorization) }
      catch { throw new Error('無法開啟系統瀏覽器。若在 PowerShell 執行，請使用 --manual 重試') }
      const { code, error } = await result
      if (!code) throw new Error(error)
      if(!await valid())throw new Error('老師會話已變更，請重新登入後授權')
      const token = await this.fetchToken('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          client_id: installed.client_id, client_secret: installed.client_secret,
          code, code_verifier: verifier, redirect_uri: redirectUri, grant_type: 'authorization_code',
        }),
      }).then(async (response) => {
        if (!response.ok) throw new Error()
        return response.json() as Promise<{ access_token?: string; expires_in?: number }>
      }).catch(() => { throw new Error('Google 授權交換失敗，請重新授權') })
      if (!token.access_token || !token.expires_in || token.expires_in < 1) {
        throw new Error('Google 未回傳可用的權杖，請重新授權')
      }
      if(!await valid())throw new Error('老師會話已變更，請重新登入後授權')
      this.access = { value: token.access_token, expires: Date.now() + token.expires_in * 1000 }
    } finally {
      clearTimeout(applies)
      listener.close()
      listener.closeAllConnections()
      this.running = false
    }
  }
}
