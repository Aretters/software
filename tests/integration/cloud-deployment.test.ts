import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { readDeployment } from '../../apps/server/src/config/deployment'
import { clearCookie, configureCookies, cookie } from '../../apps/server/src/auth/session'
import { ClassroomDatabase } from '../../apps/server/src/db/writer'
import { createCloudEntry } from '../../apps/server/src/http/bootstrap'
import { registerPrepareRoutes } from '../../apps/server/src/http/prepare-routes'
import { GoogleSheets } from '../../apps/server/src/sheets/client'
import { registerImportRoutes } from '../../apps/server/src/sheets/import-route'
import { DesktopSheetsOAuth } from '../../apps/server/src/sheets/oauth'
import { TeacherSheetsClients } from '../../apps/server/src/sheets/teacher-clients'
import { OAuthGrantError, safeReturnTo, WebOAuthFlow, WebTokenHolder, webOAuthConfig } from '../../apps/server/src/sheets/web-oauth'
import { registerWebOAuthCallback } from '../../apps/server/src/sheets/web-oauth-routes'

const origin = new URL('https://ncu-buzzer.azurewebsites.net')
const host = origin.host
const config = { clientId: 'client-id', clientSecret: 'client-secret', redirectUri: `${origin.origin}/oauth/google/callback` }

afterEach(() => configureCookies({ secure: false }))

function tokenFetch(calls: URLSearchParams[] = [], ok = true) {
  return (async (_url: unknown, init?: RequestInit) => {
    calls.push(init?.body as URLSearchParams)
    return new Response(JSON.stringify(ok ? { access_token: 'cloud-token', expires_in: 3600 } : {}), { status: ok ? 200 : 400 })
  }) as typeof fetch
}

test('readDeployment keeps local mode by default and validates cloud origin', () => {
  expect(readDeployment({})).toEqual({ mode: 'local', teacherPort: 4173, studentPort: 4174, studentHost: '127.0.0.1' })
  expect(readDeployment({ PUBLIC_ORIGIN: '  ' }).mode).toBe('local')
  const cloud = readDeployment({ PUBLIC_ORIGIN: 'https://ncu-buzzer.azurewebsites.net/', PORT: '8080' })
  expect(cloud.mode === 'cloud' && [cloud.origin.origin, cloud.port]).toEqual([origin.origin, 8080])
  expect(readDeployment({ PUBLIC_ORIGIN: origin.origin, WEBSITES_PORT: '3000' })).toMatchObject({ port: 3000 })
  expect(() => readDeployment({ PUBLIC_ORIGIN: 'http://ncu-buzzer.azurewebsites.net' })).toThrow('https')
  expect(() => readDeployment({ PUBLIC_ORIGIN: 'https://ncu-buzzer.azurewebsites.net/teacher' })).toThrow('路徑')
  expect(() => readDeployment({ PUBLIC_ORIGIN: 'https://ncu-buzzer.azurewebsites.net/?a=1' })).toThrow('路徑')
  expect(() => readDeployment({ PUBLIC_ORIGIN: 'not a url' })).toThrow('完整網址')
  expect(() => readDeployment({ PUBLIC_ORIGIN: origin.origin, PORT: '70000' })).toThrow('PORT')
  expect(() => readDeployment({ STUDENT_HOST: '0.0.0.0' })).toThrow('STUDENT_HOST')
})

test('cloud entry serves both roles on one instance and checks host, origin and JSON', async () => {
  const entry = createCloudEntry({ origin, port: 8080 }, ({ teacher, student }) => {
    teacher.post('/teacher/check', async () => ({ role: 'teacher' }))
    student.post('/student/check', async () => ({ role: 'student' }))
  })
  try {
    expect(entry.teacher).toBe(entry.student)
    const headers = { host, origin: origin.origin }
    const post = (url: string, extra: Record<string, string> = {}) =>
      entry.teacher.inject({ method: 'POST', url, headers: { ...headers, ...extra }, payload: {} })
    expect((await post('/teacher/check')).json()).toEqual({ role: 'teacher' })
    expect((await post('/student/check')).json()).toEqual({ role: 'student' })
    expect((await post('/teacher/check', { origin: 'https://evil.example' })).statusCode).toBe(403)
    expect((await post('/teacher/check', { origin: `http://${host}` })).statusCode).toBe(403)
    expect((await post('/teacher/check', { host: 'evil.example' })).statusCode).toBe(403)
    const text = await entry.teacher.inject({ method: 'POST', url: '/teacher/check', headers: { ...headers, 'content-type': 'text/plain' }, payload: 'x' })
    expect(text.statusCode).toBe(415)
    const health = await entry.teacher.inject({ method: 'GET', url: '/healthz', headers: { host: '169.254.0.1:8080' } })
    expect([health.statusCode, health.json()]).toEqual([200, { ok: true }])
    expect((await entry.teacher.inject({ method: 'GET', url: '/teacher/check', headers: { host: 'evil.example' } })).statusCode).toBe(403)
  } finally {
    await entry.close()
  }
})

test('session cookies gain Secure only in cloud mode', () => {
  expect(cookie('teacher', 'a'.repeat(64))).not.toContain('Secure')
  configureCookies({ secure: true })
  expect(cookie('student', 'a'.repeat(64))).toMatch(/; Path=\/student; .*; Secure$/)
  expect(clearCookie('teacher')).toBe('buzzer_teacher=; HttpOnly; SameSite=Strict; Path=/teacher; Max-Age=0; Secure')
})

test('cloud database uses exclusive locking with WAL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'buzzer-cloud-db-'))
  const db = new ClassroomDatabase(join(dir, 'cloud.sqlite'), { exclusive: true })
  try {
    const [locking, journal] = await db.execute([
      { sql: 'PRAGMA locking_mode', mode: 'get' }, { sql: 'PRAGMA journal_mode', mode: 'get' },
    ])
    expect([locking, journal]).toEqual([{ locking_mode: 'exclusive' }, { journal_mode: 'wal' }])
  } finally {
    await db.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('web OAuth flow uses PKCE, single-use state and expiry', async () => {
  let now = 1_000_000
  const calls: URLSearchParams[] = []
  const flow = new WebOAuthFlow(config, tokenFetch(calls), () => now)
  const url = flow.begin('teacher-1', '/teacher?activity=abc')
  expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
  expect(url.searchParams.get('client_id')).toBe('client-id')
  expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri)
  expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  const state = url.searchParams.get('state')!
  const result = await flow.complete(state, 'auth-code')
  expect(result).toEqual({ teacherId: 'teacher-1', returnTo: '/teacher?activity=abc', accessToken: 'cloud-token', expiresIn: 3600 })
  expect(createHash('sha256').update(calls[0].get('code_verifier')!).digest('base64url')).toBe(url.searchParams.get('code_challenge'))
  expect(calls[0].get('client_secret')).toBe('client-secret')
  await expect(flow.complete(state, 'auth-code')).rejects.toBeInstanceOf(OAuthGrantError)
  await expect(flow.complete('unknown', 'auth-code')).rejects.toThrow('過期或無效')

  const expired = flow.begin('teacher-1', '/teacher').searchParams.get('state')!
  now += 10 * 60 * 1000
  await expect(flow.complete(expired, 'auth-code')).rejects.toThrow('過期或無效')

  const failing = new WebOAuthFlow(config, tokenFetch([], false), () => now)
  const denied = failing.begin('teacher-1', '/teacher').searchParams.get('state')!
  await expect(failing.complete(denied, 'auth-code')).rejects.toThrow('交換失敗')
  const cancelled = failing.begin('teacher-1', '/teacher').searchParams.get('state')!
  await expect(failing.complete(cancelled, undefined)).rejects.toThrow('取消')
})

test('returnTo only allows teacher paths and config requires both OAuth values', () => {
  expect(safeReturnTo('/teacher?activity=1f0e')).toBe('/teacher?activity=1f0e')
  for (const value of ['https://evil.example', '//evil.example', '/student', '/teacher/../x', '/teacher?x=<script>', 42]) {
    expect(safeReturnTo(value)).toBe('/teacher')
  }
  expect(webOAuthConfig({ GOOGLE_OAUTH_CLIENT_ID: 'id' }, origin)).toBeUndefined()
  expect(webOAuthConfig({ GOOGLE_OAUTH_CLIENT_ID: 'id', GOOGLE_OAUTH_CLIENT_SECRET: 's' }, origin)?.redirectUri)
    .toBe('https://ncu-buzzer.azurewebsites.net/oauth/google/callback')
})

async function cloudApp(flow: WebOAuthFlow | undefined) {
  configureCookies({ secure: true })
  const db = new ClassroomDatabase(':memory:')
  const clients = new TeacherSheetsClients('', () => new WebTokenHolder())
  const oauth = new DesktopSheetsOAuth()
  const entry = createCloudEntry({ origin, port: 8080 }, (apps) => {
    registerPrepareRoutes(apps, db, { username: '', passwordHash: '' })
    registerImportRoutes(apps.teacher, db, oauth, new GoogleSheets(oauth, ''), 'unused.json', clients, { flow })
    if (flow) registerWebOAuthCallback(apps.teacher, flow, clients)
  })
  const req = (method: 'GET' | 'POST', url: string, payload?: object, cookie?: string) => entry.teacher.inject({
    method, url, ...(payload ? { payload } : {}), headers: { host, origin: origin.origin, ...(cookie ? { cookie } : {}) },
  })
  const account = { displayName: '雲端老師', username: 'cloud_teacher', password: 'test-password', confirmPassword: 'test-password' }
  expect((await req('POST', '/teacher/register', account)).statusCode).toBe(201)
  const login = await req('POST', '/teacher/login', { username: account.username, password: account.password })
  expect(String(login.headers['set-cookie'])).toContain('; Secure')
  const session = login.cookies.map((c) => `${c.name}=${c.value}`).join('; ')
  const teacherId = (await req('GET', '/teacher/session', undefined, session)).json().teacher.id as string
  return { db, entry, clients, req, session, teacherId, async close() { await entry.close(); await db.close() } }
}

test('cloud authorize returns a Google URL and the callback stores the token for that teacher', async () => {
  const flow = new WebOAuthFlow(config, tokenFetch())
  const app = await cloudApp(flow)
  try {
    expect((await app.req('POST', '/teacher/google/authorize', {})).statusCode).toBe(401)
    const started = await app.req('POST', '/teacher/google/authorize', { returnTo: '/teacher?activity=abc' }, app.session)
    expect(started.statusCode).toBe(200)
    const url = new URL(started.json().authorizeUrl)
    const state = url.searchParams.get('state')!
    // Google 導回為跨站導向，SameSite=Strict Cookie 不會送出，回呼不得依賴 Cookie。
    const callback = await app.req('GET', `/oauth/google/callback?state=${encodeURIComponent(state)}&code=auth-code`)
    expect([callback.statusCode, callback.headers.location]).toEqual([303, '/teacher?activity=abc&google=ok'])
    expect(callback.headers['cache-control']).toBe('no-store')
    expect(app.clients.forTeacher(app.teacherId).oauth.bearerToken).toBe('cloud-token')
    expect(app.clients.forTeacher('another-teacher').oauth.bearerToken).toBeUndefined()

    const replay = await app.req('GET', `/oauth/google/callback?state=${encodeURIComponent(state)}&code=auth-code`)
    expect(replay.headers.location).toBe('/teacher?google=error')
    const denied = await app.req('POST', '/teacher/google/authorize', { returnTo: 'https://evil.example' }, app.session)
    const deniedState = new URL(denied.json().authorizeUrl).searchParams.get('state')!
    const cancelled = await app.req('GET', `/oauth/google/callback?state=${encodeURIComponent(deniedState)}&error=access_denied`)
    expect(cancelled.headers.location).toBe('/teacher?google=error')
  } finally {
    await app.close()
  }
})

test('cloud authorize explains when Google OAuth is not configured', async () => {
  const app = await cloudApp(undefined)
  try {
    const response = await app.req('POST', '/teacher/google/authorize', {}, app.session)
    expect([response.statusCode, response.json().code]).toEqual([503, 'GOOGLE_NOT_CONFIGURED'])
    expect((await app.req('GET', '/oauth/google/callback?state=x&code=y')).statusCode).toBe(404)
  } finally {
    await app.close()
  }
})
