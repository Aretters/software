import type { FastifyInstance } from 'fastify'
import type { TeacherSheetsClients } from './teacher-clients.ts'
import { OAuthGrantError, type WebOAuthFlow, type WebTokenHolder } from './web-oauth.ts'

function withStatus(returnTo: string, status: 'ok' | 'error') {
  const url = new URL(returnTo, 'http://placeholder')
  url.searchParams.set('google', status)
  return url.pathname + url.search
}

/**
 * Google 導回的回呼。跨站導向時 SameSite=Strict 的老師 Cookie 不會送出，
 * 因此以一次性 state 綁定發起授權的老師，而非依賴 Cookie。
 */
export function registerWebOAuthCallback(
  app: FastifyInstance, flow: WebOAuthFlow, clients: TeacherSheetsClients<WebTokenHolder>,
) {
  app.get<{ Querystring: Record<string, string | undefined> }>('/oauth/google/callback', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer')
    try {
      const grant = await flow.complete(request.query.state, request.query.error ? undefined : request.query.code)
      clients.forTeacher(grant.teacherId).oauth.set(grant.accessToken, grant.expiresIn)
      return reply.redirect(withStatus(grant.returnTo, 'ok'), 303)
    } catch (error) {
      const returnTo = error instanceof OAuthGrantError ? error.returnTo : '/teacher'
      return reply.redirect(withStatus(returnTo, 'error'), 303)
    }
  })
}
