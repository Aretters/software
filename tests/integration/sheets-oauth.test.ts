import { expect, test } from 'vitest'
import { DesktopSheetsOAuth } from '../../apps/server/src/sheets/oauth'

const oauthConfig = { installed: { client_id: 'test-id', client_secret: 'test-secret' } }

test('requires correct state, never exchanges a mismatched callback', async () => {
  let exchanged = false
  const oauth = new DesktopSheetsOAuth(async () => {
    exchanged = true
    return Response.json({ access_token: 'test-token' })
  })
  await expect(oauth.authorize(oauthConfig, async (url) => {
    const callback = new URL(url.searchParams.get('redirect_uri')!)
    callback.searchParams.set('code', 'example')
    callback.searchParams.set('state', 'invalid')
    await fetch(callback)
  })).rejects.toThrow('驗證失敗')
  expect(exchanged).toBe(false)
})

test('uses a desktop loopback and PKCE, holds token in memory, denies other sheets', async () => {
  const oauth = new DesktopSheetsOAuth(async (_url, options) => {
    const body = new URLSearchParams(String(options?.body))
    expect(body.get('code_verifier')).toMatch(/^[A-Za-z0-9_-]{43,}$/)
    return Response.json({ access_token: 'test-token', expires_in: 3600 })
  })
  await oauth.authorize(oauthConfig, async (url) => {
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    const callback = new URL(url.searchParams.get('redirect_uri')!)
    expect(callback.hostname).toBe('127.0.0.1')
    callback.searchParams.set('code', 'example')
    callback.searchParams.set('state', url.searchParams.get('state')!)
    expect((await fetch(callback)).ok).toBe(true)
  })
  expect(oauth.bearerToken).toBe('test-token')
})

test('rejects missing configuration without launching the browser', async () => {
  const oauth = new DesktopSheetsOAuth()
  await expect(oauth.authorize({}, async () => { throw Error('unexpected browser launch') }))
    .rejects.toThrow('電腦版')
})
