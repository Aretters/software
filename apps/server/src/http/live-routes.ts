import { ownedActivity } from '../auth/activity-owner.ts'
import type { FastifyInstance } from 'fastify'
import { acceptSubmission, openActivity } from '../activity/receive.ts'
import { throttle } from '../admission/limits.ts'
import type { ReceiveQueue } from '../admission/fifo.ts'
import { cookieName, getSession } from '../auth/session.ts'
import type { ClassroomDatabase } from '../db/writer.ts'
import { fail } from './prepare-routes.ts'

const busy = '目前作答人數較多，請稍後再試'
type Params = { Params: { id: string } }

export function registerLiveRoutes(apps: { teacher: FastifyInstance; student: FastifyInstance }, db: ClassroomDatabase, queue: ReceiveQueue) {
  const sessionLimit = throttle(2, 2)
  const activityLimit = throttle(60, 60)
  apps.teacher.post<Params>('/teacher/activities/:id/start', async (request, reply) => {
    const action = queue.enqueue('teacher', async () => {
      const session = await getSession(db, request, 'teacher')
      if(!session)return undefined
      const owner=await ownedActivity(db,request,request.params.id)
      if(owner.status!==200)return 'forbidden' as const
      return await openActivity(db,request.params.id)
    })
    if (!action) return fail(request, reply, 503, 'BUSY', busy)
    const opened = await action
    if (opened === undefined) return fail(request, reply, 401, 'LOGIN_REQUIRED', '請先登入老師帳號')
    if(opened==='forbidden')return fail(request,reply,404,'NOT_FOUND','找不到這場活動')
    if (!opened) return fail(request, reply, 409, 'WRONG_PHASE', '請先匯入題目，只能在準備階段開始')
    return { phase: 'answer' }
  })
  apps.student.post<Params>('/student/activities/:id/submissions', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>
    const text = typeof body.answerText === 'string' ? body.answerText.trim() : ''
    if (Array.from(text).length > 512) return fail(request, reply, 413, 'TOO_LONG', '答案超過長度限制')
    const question = body.questionNo
    if (typeof question !== 'string' || !/^[1-9]\d*(?:（[1-9]\d*）)?$/.test(question) ||
        !text || text.includes('\0') || Object.keys(body).some((key) => !['answerText', 'questionNo'].includes(key))) {
      return fail(request, reply, 400, 'INVALID_SUBMISSION', '請選擇有效題號並輸入答案')
    }
    const token = request.headers.cookie?.split(';').map((item) => item.trim()).find((item) =>
      item.startsWith(cookieName('student') + '='))?.split('=')[1]
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return fail(request, reply, 401, 'JOIN_REQUIRED', '請先加入活動')
    if (!sessionLimit(token) || !activityLimit(request.params.id)) return fail(request, reply, 429, 'RATE_LIMIT', busy)

    const received = Date.now()
    const action = queue.enqueue('student', async () => {
      const session = await getSession(db, request, 'student')
      if (!session) return 'unauthenticated'
      if (session.activity_id !== request.params.id || !session.group_id) return 'forbidden'
      return acceptSubmission(db, request.params.id, session.group_id, question, text, received)
    })
    if (!action) return fail(request, reply, 503, 'BUSY', busy)
    const result = await action
    if (result === 'unauthenticated') return fail(request, reply, 401, 'JOIN_REQUIRED', '請先加入活動')
    if (result === 'forbidden') return fail(request, reply, 403, 'WRONG_ACTIVITY', '無法操作其他活動')
    if (result === 'wrong-phase') return fail(request, reply, 409, 'WRONG_PHASE', '目前未開放作答')
    if (result === 'duplicate') return fail(request, reply, 409, 'ALREADY_ANSWERED', '本組已作答')
    if (result === 'invalid-question') return fail(request, reply, 400, 'INVALID_QUESTION', '找不到這個題號')
    return reply.code(201).send({ questionNo: question, accepted: true })
  })
}
