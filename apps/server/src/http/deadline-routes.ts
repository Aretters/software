import type { FastifyInstance } from 'fastify'
import { record } from '../auth/validation.ts'
import type { ClassroomDatabase } from '../db/writer.ts'
import { setTimer, validDuration } from '../activity/deadline.ts'
import { fail } from './prepare-routes.ts'

/** E-11：老師在準備階段設定整場倒數。活動歸屬由 prepare-routes 的 preHandler 先驗證。 */
export function registerDeadlineRoutes(teacher: FastifyInstance, db: ClassroomDatabase) {
  teacher.put<{ Params: { id: string } }>('/teacher/activities/:id/timer', async (request, reply) => {
    const body = record(request.body, ['durationSeconds'])
    if (!body || !('durationSeconds' in body) || !validDuration(body.durationSeconds)) {
      return fail(request, reply, 400, 'INVALID_TIMER', '倒數請設定為不計時，或 1 至 3600 的整數秒')
    }
    const result = await setTimer(db, request.params.id, body.durationSeconds)
    if (!result.ok) {
      return result.reason === 'LEGACY_MODE'
        ? fail(request, reply, 409, 'LEGACY_MODE', '此活動不支援整場倒數，請建立新活動')
        : fail(request, reply, 409, 'WRONG_PHASE', '只能在活動開始前設定倒數')
    }
    return { durationSeconds: result.durationSeconds }
  })
}
