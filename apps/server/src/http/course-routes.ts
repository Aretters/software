import {ReceiveQueue} from '../admission/fifo.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { ClassroomDatabase } from '../db/writer.ts'
import { cookie, createToken, getSession, tokenHash } from '../auth/session.ts'
import { record, uuid } from '../auth/validation.ts'
import { hashPassword, checkPassword } from '../auth/password.ts'
import { throttle } from '../admission/limits.ts'
import { groupKey } from '../courses/courses.ts'

const historyCookie = (role: 'teacher' | 'student') => `buzzer_history_${role}`
function readCookie(request: FastifyRequest, name: string) {
  const value = request.headers.cookie?.split(';').map(p => p.trim()).find(p => p.startsWith(name + '='))?.slice(name.length + 1)
  return value && /^[\w-]{20,128}$/.test(value) ? value : undefined
}
/** ADMIN_GOOGLE_SUBS: comma-separated Google account UIDs of site administrators (several allowed). */
export function adminSubs(env: NodeJS.ProcessEnv = process.env) {
  return (env.ADMIN_GOOGLE_SUBS ?? '').split(',').map(s => s.trim()).filter(s => /^[\w-]{1,255}$/.test(s))
}

const messages: Record<string, [number, string]> = {
  REQUEST_CONFLICT:[409,'此建立識別已用於其他活動或課程'], CREATE_INTENT_UNVERIFIABLE:[409,'無法核對原建立內容'], NEW_ACTIVITY_RULES_REQUIRED:[400,'新活動只支援第2版規則'], INVALID_ACTIVITY:[400,'請檢查活動名稱與操作識別'], INVALID_RULES:[400,'活動規則格式不正確'], INVALID_TIMER:[400,'時間須1至3600秒'],
  ACCOUNT_LOGIN_REQUIRED: [401, '請先用 Google 帳號登入'], ADMIN_REQUIRED: [403, '只有網站管理員可以授予教師資格'], ACCOUNT_UNKNOWN: [404, '找不到這個帳號 UID，請對方先用 Google 登入一次'],
  TEACHER_GRANT_REQUIRED: [403, '這個帳號尚未取得教師資格，請聯絡網站管理員'], NOT_FOUND: [404, '找不到課程或沒有權限'], INVALID_INPUT: [400, '請檢查輸入欄位後重新送出'],
  COURSE_NOT_FOUND: [404, '課程代碼不正確'], ALREADY_IN_GROUP: [409, '你在這門課已有小組；如加錯組，請先從課程頁退出小組'], GROUP_EXISTS: [409, '這個組名已存在，請改用「加入小組」'],
  GROUP_NOT_FOUND: [404, '找不到這個組名，第一位組員請用「建立小組」'], GROUP_PASSWORD_INCORRECT: [403, '組名或密碼不正確'], CONFIRM_MISMATCH: [409, '請輸入完整的課程名稱以確認刪除'],
  JOIN_CLOSED: [409, '活動已結束，未參加的小組不能再加入'], LOGIN_REQUIRED: [401, '老師登入已失效，請重新從課程進入'], CODE_UNAVAILABLE: [503, '暫時無法產生課程代碼，請重試'],
  EXPORT_IN_PROGRESS: [409, '有活動的試算表寫回待查核，暫時不能刪除課程'], ACTIVITY_REFERENCED: [409, '課程中的活動被其他活動作為前場，暫時不能刪除'], RATE_LIMIT: [429, '嘗試次數過多，請稍後再試'],
}
function failure(request: FastifyRequest, reply: FastifyReply, error: unknown) {
  const code = error instanceof Error && error.message.startsWith('DOMAIN:') ? error.message.slice(7) : 'OPERATION_FAILED'
  const [status, message] = messages[code] ?? [500, '操作未完成，請稍後重試']
  return reply.code(status).header('Cache-Control', 'private, no-store').send({ code, message, requestId: request.id })
}

/** 008 Google accounts and courses (OpenSpec parity, phase 2). All routes sit under the role path so the history cookie applies. */
export function registerCourseRoutes(apps: { teacher: FastifyInstance; student: FastifyInstance }, db: ClassroomDatabase, queue=new ReceiveQueue()) {
  const passwordLimit = throttle(10, 60)
  const run = async (request: FastifyRequest, reply: FastifyReply, role: 'teacher' | 'student', kind: string, extra: Record<string, unknown> = {}) => {
    const history = readCookie(request, historyCookie(role))
    try {
      const operation=()=>db.operation('course',{kind,role,historyHash:history?tokenHash(history):undefined,adminSubs:adminSubs(),now:Date.now(),...extra});
      const pending=kind==='course-activity-create'?queue.enqueue('teacher',operation):operation();
      if(!pending)return reply.header('Retry-After','1').code(503).send({code:'BUSY',message:'建立活動正在排隊，請稍後重試',requestId:request.id});
      return reply.header('Cache-Control','private, no-store').send(await pending)
    }
    catch (error) { return failure(request, reply, error) }
  }
  const t = apps.teacher, s = apps.student
  t.get('/teacher/account', (request, reply) => run(request, reply, 'teacher', 'home'))
  s.get('/student/account', (request, reply) => run(request, reply, 'student', 'home'))
  t.post('/teacher/account/grant-teacher', (request, reply) => {
    const body = record(request.body, ['uid'])
    if (!body || typeof body.uid !== 'string') return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    return run(request, reply, 'teacher', 'grant-teacher', { uid: body.uid.trim() })
  })
  // A granted teacher (or a course's assistant) receives the ordinary teacher session used by every activity page.
  t.post('/teacher/account/session', async (request, reply) => {
    if (request.body !== undefined && !record(request.body, [])) return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    const session = createToken(), history = readCookie(request, historyCookie('teacher'))
    try {
      const result = await db.operation('course', { kind: 'teacher-session', role: 'teacher', historyHash: history ? tokenHash(history) : undefined, adminSubs: adminSubs(), tokenHash: session.hash, expires: session.expires })
      return reply.header('Set-Cookie', cookie('teacher', session.token)).header('Cache-Control', 'private, no-store').send(result)
    } catch (error) { return failure(request, reply, error) }
  })
  t.post('/teacher/courses', (request, reply) => {
    const body = record(request.body, ['name'])
    if (!body || typeof body.name !== 'string') return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    return run(request, reply, 'teacher', 'course-create', { name: body.name })
  })
  t.get<{ Params: { courseId: string } }>('/teacher/courses/:courseId', (request, reply) => run(request, reply, 'teacher', 'course-detail', { courseId: request.params.courseId }))
  s.get<{ Params: { courseId: string } }>('/student/courses/:courseId', (request, reply) => run(request, reply, 'student', 'course-detail', { courseId: request.params.courseId }))
  for (const method of ['POST', 'DELETE'] as const) t.route<{ Params: { courseId: string } }>({ method, url: '/teacher/courses/:courseId/tas', handler: (request, reply) => {
    const body = record(request.body, ['uid'])
    if (!body || typeof body.uid !== 'string') return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    return run(request, reply, 'teacher', method === 'POST' ? 'course-add-ta' : 'course-remove-ta', { courseId: request.params.courseId, uid: body.uid.trim() })
  } })
  t.post<{ Params: { courseId: string; groupId: string } }>('/teacher/courses/:courseId/groups/:groupId/password', async (request, reply) => {
    const body = record(request.body, ['password'])
    if (!body || typeof body.password !== 'string' || Array.from(body.password).length < 8 || Array.from(body.password).length > 128) return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    return run(request, reply, 'teacher', 'course-group-reset', { courseId: request.params.courseId, groupId: request.params.groupId, newHash: await hashPassword(body.password) })
  })
  t.post<{ Params: { courseId: string } }>('/teacher/courses/:courseId/activities', async (request, reply) => {
    const body = record(request.body, ['name', 'requestId'])
    if (!body || typeof body.name !== 'string' || !uuid(body.requestId)) return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    const actor = await getSession(db, request, 'teacher')
    if (!actor?.teacher_id) return failure(request, reply, new Error('DOMAIN:LOGIN_REQUIRED'))
    return run(request, reply, 'teacher', 'course-activity-create', { courseId: request.params.courseId, name: body.name, requestId: body.requestId, actor })
  })
  t.delete<{ Params: { courseId: string } }>('/teacher/courses/:courseId', async (request, reply) => {
    const body = record(request.body, ['confirmName'])
    if (!body || typeof body.confirmName !== 'string') return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    const actor = await getSession(db, request, 'teacher')
    if (!actor?.teacher_id) return failure(request, reply, new Error('DOMAIN:LOGIN_REQUIRED'))
    return run(request, reply, 'teacher', 'course-delete', { courseId: request.params.courseId, confirmName: body.confirmName, actor })
  })
  // Students: the first member creates the group with a password (at least 8 characters); others join with the same name and password.
  s.post('/student/courses/groups', async (request, reply) => {
    const body = record(request.body, ['courseCode', 'groupName', 'password', 'create'])
    if (!body || typeof body.courseCode !== 'string' || typeof body.groupName !== 'string' || typeof body.password !== 'string' || typeof body.create !== 'boolean' || Array.from(body.password).length < 8 || Array.from(body.password).length > 128) return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    if (!passwordLimit(request.ip)) return failure(request, reply, new Error('DOMAIN:RATE_LIMIT'))
    if (body.create) return run(request, reply, 'student', 'group-create', { courseCode: body.courseCode, groupName: body.groupName, newHash: await hashPassword(body.password) })
    const [group] = await db.execute<[{ id: string; scrypt_hash: string; credential_revision: number } | undefined]>([{ sql: 'SELECT g.id,g.scrypt_hash,g.credential_revision FROM course_group g JOIN course c ON c.id=g.course_id WHERE c.code=? AND g.name_key=?', params: [body.courseCode.trim().toUpperCase(), groupKey(body.groupName)], mode: 'get' }])
    const valid = group ? await checkPassword(body.password, group.scrypt_hash) : false
    return run(request, reply, 'student', 'group-join', { courseCode: body.courseCode, groupName: body.groupName, ...(valid && group ? { verifiedGroupId: group.id, verifiedRevision: group.credential_revision } : {}) })
  })
  s.post<{ Params: { courseId: string } }>('/student/courses/:courseId/leave', (request, reply) => {
    const body = record(request.body, ['membershipId'])
    if (!body || !uuid(body.membershipId)) return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    return run(request, reply, 'student', 'group-leave', { courseId: request.params.courseId, membershipId: body.membershipId })
  })
  // Entering a course activity needs no group password: the verified course membership is the credential.
  s.post<{ Params: { activityId: string } }>('/student/courses/activities/:activityId/enter', async (request, reply) => {
    if (request.body !== undefined && !record(request.body, [])) return failure(request, reply, new Error('DOMAIN:INVALID_INPUT'))
    const session = createToken(), history = readCookie(request, historyCookie('student'))
    try {
      const result = await db.operation('course', { kind: 'enter-activity', role: 'student', historyHash: history ? tokenHash(history) : undefined, activityId: request.params.activityId, tokenHash: session.hash, expires: session.expires })
      return reply.header('Set-Cookie', cookie('student', session.token)).header('Cache-Control', 'private, no-store').send(result)
    } catch (error) { return failure(request, reply, error) }
  })
}
