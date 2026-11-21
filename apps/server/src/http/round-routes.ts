import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { ClassroomDatabase } from '../db/writer.ts';
import type { ReceiveQueue } from '../admission/fifo.ts';
import { ownedActivity } from '../auth/activity-owner.ts';
import { record, uuid } from '../auth/validation.ts';
import { fail } from './prepare-routes.ts';
import { changeRound } from '../activity/rounds.ts';
import { serverNow, type Clock } from '../activity/clock.ts';
export function operationFailure(req: FastifyRequest, reply: FastifyReply, error: unknown) {
    if (!(error instanceof Error) || !error.message.startsWith('DOMAIN:'))
        return fail(req, reply, 500, 'OPERATION_FAILED', '暫時無法完成操作，請稍後重試');
    const code = error.message.replace(/^DOMAIN:/, '');
    if (code === 'CLASSROOM_NOT_READY') return fail(req, reply, 409, code, '006 新教室功能尚未完成，請先使用既有活動；未完成共同驗收前不會啟用');
    const messages: Record<string, string> = { EXPORT_IN_PROGRESS:'正在寫回或查核Google結果，暫時不能改判，請先確認寫回狀態', NOT_FOUND: '找不到這場活動、題目或已收答案', LOGIN_REQUIRED: '老師登入已過期，請重新登入', WRONG_PHASE: '目前活動階段無法執行此操作', LEGACY_MODE: '歷史活動不提供下注與逐題操作，請建立新活動', ROUND_ORDER: '請先關閉目前題目，再依原講義順序開放下一題', ROUND_CLOSED: '請先關閉本題再判分；開關題須符合目前回合狀態', VERSION_CONFLICT: '畫面版本已更新，請載入最新狀態後重試', REQUEST_CONFLICT: '同一操作識別不能用於不同內容，請重新操作' };
    return fail(req, reply, code === 'NOT_FOUND' ? 404 : code === 'LOGIN_REQUIRED' ? 401 : 409, code, messages[code] ?? '活動狀態已改變，請重新整理後重試');
}
export function registerRoundRoutes(teacher: FastifyInstance, db: ClassroomDatabase, queue: ReceiveQueue, clock: Clock = serverNow) {
    for (const action of ['open', 'close'] as const) {
        teacher.post<{
            Params: {
                id: string;
            };
        }>(`/teacher/activities/:id/rounds/${action}`, async (req, reply) => {
            const body = record(req.body, ['questionNo', 'requestId', 'expectedRevision']);
            if (!body || typeof body.questionNo !== 'string' || !/^[1-9]\d*(?:（[1-9]\d*）)?$/.test(body.questionNo) || !uuid(body.requestId) || !Number.isInteger(body.expectedRevision) || Number(body.expectedRevision) < 0)
                return fail(req, reply, 400, 'INVALID_ROUND', '請提供有效題號、操作識別與非負版本');
            const pending = queue.enqueue('teacher', async () => {
                const owner = await ownedActivity(db, req, req.params.id);
                if (owner.status !== 200)
                    throw new Error(owner.status === 401 ? 'DOMAIN:LOGIN_REQUIRED' : 'DOMAIN:NOT_FOUND');
                return changeRound(db, `round-${action}`, { id: req.params.id, ...body, time: clock() }, owner.session);
            });
            if (!pending)
                return fail(req, reply, 503, 'BUSY', '老師操作正在排隊，請稍後重試');
            try {
                return await pending;
            }
            catch (error) {
                return operationFailure(req, reply, error);
            }
        });
    }
}
