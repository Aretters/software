import { TeacherSheetsClients } from './sheets/teacher-clients.ts'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { registerEndRoute } from './http/end-route.ts'
import { registerRoundRoutes } from './http/round-routes.ts'
import { registerScoringRoutes } from './http/scoring-routes.ts'
import { registerUnitRoutes } from './http/unit-routes.ts'
import { registerBonusRoutes } from './http/bonus-routes.ts'
import { registerDeadlineRoutes } from './http/deadline-routes.ts'
import { DeadlineScheduler } from './activity/deadline-scheduler.ts'
import { registerExportRoute } from './sheets/export-route.ts'
import { ReceiveQueue } from './admission/fifo.ts'
import { registerLiveRoutes } from './http/live-routes.ts'
import { registerViewRoutes } from './http/view-routes.ts'
import { ClassroomDatabase } from './db/writer.ts'
import { createCloudEntry, createEntries } from './http/bootstrap.ts'
import { registerPrepareRoutes } from './http/prepare-routes.ts'
import { GoogleSheets } from './sheets/client.ts'
import { registerImportRoutes } from './sheets/import-route.ts'
import { DesktopSheetsOAuth } from './sheets/oauth.ts'
import { ServiceAccountAuth, parseServiceAccount } from './sheets/service-account.ts'
import { readDeployment } from './config/deployment.ts'
import { configureCookies } from './auth/session.ts'
import { WebOAuthFlow, WebTokenHolder, webOAuthConfig, type SheetsAuth } from './sheets/web-oauth.ts'
import { registerWebOAuthCallback } from './sheets/web-oauth-routes.ts'
import { DisplayWorker } from './sheets/display-worker.ts'
import { setDisplayAuthorization } from './sheets/display-authorization.ts'
import { IdentityFlow, googleTokenVerifier, identityConfig } from './identity/oidc.ts'
import { registerIdentityRoutes, registerIdentityCallback } from './http/identity-routes.ts'
import { registerCourseRoutes } from './http/course-routes.ts'

async function start() {
  const deployment = readDeployment()
  const cloud = deployment.mode === 'cloud'
  configureCookies({ secure: cloud })
  const database = resolve(process.env.DATABASE_PATH ?? 'data/classroom.sqlite')
  await mkdir(dirname(database), { recursive: true })
  const db = new ClassroomDatabase(database, { exclusive: cloud })
  const auth = { username: process.env.TEACHER_USERNAME ?? '', passwordHash: process.env.TEACHER_PASSWORD_HASH ?? '' }
  const allowlist = process.env.SHEETS_ALLOWED_SPREADSHEET_IDS ?? ''
  const oauth = new DesktopSheetsOAuth()
  const sheets = new GoogleSheets(oauth, allowlist)
  // Cloud Sheets (OpenSpec parity): with GOOGLE_SERVICE_ACCOUNT_JSON every teacher's import and writeback uses the server's service
  // account, so writeback continues after logout or restart. Without it the cloud keeps per-teacher OAuth.
  let service: ServiceAccountAuth | undefined
  if (cloud) {
    try { const key = parseServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON); if (key) service = new ServiceAccountAuth(key) }
    catch (error) { console.error(error instanceof Error ? error.message : 'GOOGLE_SERVICE_ACCOUNT_JSON 無法使用') }
  }
  const webClients = cloud && !service ? new TeacherSheetsClients(allowlist, () => new WebTokenHolder()) : undefined
  const clients: TeacherSheetsClients<SheetsAuth> = service ? new TeacherSheetsClients<SheetsAuth>(allowlist, () => service!) : webClients ?? new TeacherSheetsClients(allowlist)
  const webConfig = deployment.mode === 'cloud' ? webOAuthConfig(process.env, deployment.origin) : undefined
  const webFlow = webConfig ? new WebOAuthFlow(webConfig) : undefined
  if (cloud && !service && !webFlow) console.warn('未設定 GOOGLE_OAUTH_CLIENT_ID／GOOGLE_OAUTH_CLIENT_SECRET，Google 試算表匯入與寫回將無法使用')

  const bundle = new URL('../../web/dist/', import.meta.url)
  const urls = deployment.mode === 'cloud'
    ? { teacher: new URL('/teacher?courses=1', deployment.origin).toString(), student: new URL('/student', deployment.origin).toString() }
    : {
        teacher: `http://127.0.0.1:${deployment.teacherPort}/teacher`,
        student: `http://${deployment.studentHost.includes(':') ? `[${deployment.studentHost}]` : deployment.studentHost}:${deployment.studentPort}/student`,
      }

  // 006 Google 歷史登入：與試算表授權分開；雲端用單一回呼，本機各角色入口各自的回呼網址。
  const identityOrigin = (role: 'teacher' | 'student') => deployment.mode === 'cloud' ? deployment.origin.toString()
    : role === 'teacher' ? `http://127.0.0.1:${deployment.teacherPort}` : `http://${deployment.studentHost.includes(':') ? `[${deployment.studentHost}]` : deployment.studentHost}:${deployment.studentPort}`
  const identityFlow = (role: 'teacher' | 'student') => { const config = identityConfig(process.env, identityOrigin(role)); return config ? new IdentityFlow(config, googleTokenVerifier(config)) : undefined }
  const identityFlows = { teacher: identityFlow('teacher'), student: identityFlow('student') }
  // 開始、送答、結束與自動到期共用同一個 FIFO（E-11 自動結束不得越過已入列答案）。
  const queue = new ReceiveQueue()
  const deadlines = new DeadlineScheduler(db, queue)
  // 006 即時展示：一個背景外部工作者，不占用 FIFO 或 writer 等待 Google。
  setDisplayAuthorization(teacherId => Boolean(service) || Boolean(clients.forTeacher(teacherId).oauth.bearerToken))
  const display = new DisplayWorker(db, teacherId => clients.forTeacher(teacherId).sheets)
  const register = (apps: { teacher: FastifyInstance; student: FastifyInstance }) => {
    registerPrepareRoutes(apps, db, auth, queue)
    registerLiveRoutes(apps, db, queue)
    registerRoundRoutes(apps.teacher, db, queue)
    registerScoringRoutes(apps.teacher, db, queue)
    registerEndRoute(apps.teacher, db, queue)
    registerExportRoute(apps.teacher, db, sheets, clients)
    registerViewRoutes(apps, db)
    registerBonusRoutes(apps, db)
    registerUnitRoutes(apps, db, queue)
    registerDeadlineRoutes(apps.teacher, db, queue)
    registerImportRoutes(apps.teacher, db, oauth, sheets,
      resolve(process.env.SHEETS_OAUTH_CLIENT_PATH ?? 'credentials/google-oauth-client.json'), clients,
      cloud ? { flow: webFlow } : undefined, service)
    if (webClients && webFlow) registerWebOAuthCallback(apps.teacher, webFlow, webClients)
    registerIdentityRoutes(apps, db, identityFlows)
    registerCourseRoutes(apps, db, queue)
    for (const app of new Set([apps.teacher, apps.student])) registerIdentityCallback(app, db, identityFlows)
    const render = async () => (await readFile(new URL('index.html', bundle), 'utf8')).replace(
      '<div id="root">', `<div id="root" data-teacher-url="${urls.teacher}" data-student-url="${urls.student}">`,
    )
    const page = async (_: unknown, reply: FastifyReply) => reply.type('text/html; charset=utf-8').send(await render())
    // 雲端模式 teacher 與 student 是同一個 instance，靜態路由只註冊一次。
    for (const app of new Set([apps.teacher, apps.student])) {
      app.get('/', page)
      if (app === apps.teacher) app.get('/teacher', page)
      if (app === apps.student) app.get('/student', page)
      app.get<{ Params: { file: string } }>('/assets/:file', async (request, reply) => {
        const { file } = request.params
        if (!/^[\w-]+\.(css|js)$/.test(file)) return reply.code(404).send()
        const bytes = await readFile(new URL(`assets/${file}`, bundle)).catch(() => undefined)
        if (!bytes) return reply.code(404).send()
        return reply.type(file.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8').send(bytes)
      })
    }
  }
  const entries = deployment.mode === 'cloud'
    ? createCloudEntry({ origin: deployment.origin, port: deployment.port }, register)
    : createEntries(deployment, register)
  try {
    // 重啟前已到期的活動，在對外服務前先收斂為結果。
    await deadlines.sweep()
    await entries.listen()
    deadlines.start()
    display.start()
  }
  catch {
    await db.close()
    throw new Error(cloud ? '無法啟動雲端入口，請檢查 PORT 設定' : '無法啟動師生入口，請檢查 IP 與連接埠是否已使用')
  }
  console.log(cloud ? `雲端模式：老師 ${urls.teacher}；學生 ${urls.student}` : `老師：${urls.teacher.replace(/\/teacher$/, '')}；學生：${urls.student}`)
  const close = async () => { await deadlines.stop(); await display.stop(); await entries.close(); await db.close() }
  process.once('SIGINT', () => { void close() })
  process.once('SIGTERM', () => { void close() })
}

start().catch((error: Error) => {
  console.error(error.message)
  process.exitCode = 1
})
