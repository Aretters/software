import type { FastifyInstance } from 'fastify';
import type { ClassroomDatabase } from '../db/writer.ts';
import type { ReceiveQueue } from '../admission/fifo.ts';
import { ownedActivity } from '../auth/activity-owner.ts';
import { record, uuid } from '../auth/validation.ts';
import { fail } from './prepare-routes.ts';
import { judgeSubmission } from '../activity/scoring.ts';
import { operationFailure } from './round-routes.ts';
import { serverNow } from '../activity/clock.ts';
export function registerScoringRoutes(teacher: FastifyInstance, db: ClassroomDatabase, queue: ReceiveQueue) {
    teacher.put<{
        Params: {
            id: string;
        };
    }>('/teacher/activities/:id/judgments', async (req, reply) => {
        const body = record(req.body, ['groupId', 'questionNo', 'status', 'expectedRevision', 'requestId']);
        if (!body || typeof body.groupId !== 'string' || !/^[\w-]{1,64}$/.test(body.groupId) || typeof body.questionNo !== 'string' || !/^[1-9]\d*(?:（[1-9]\d*）)?$/.test(body.questionNo) || !['pending','correct', 'incorrect'].includes(String(body.status)) || !Number.isInteger(body.expectedRevision) || Number(body.expectedRevision) < 0 || !uuid(body.requestId))
            return fail(req, reply, 400, 'INVALID_JUDGMENT', '請提供有效組別、題號、正誤、版本與操作識別');
        const pending = queue.enqueue('teacher', async () => {
            const owner = await ownedActivity(db, req, req.params.id, true);
            if (owner.status !== 200)
                throw new Error(owner.status === 401 ? 'DOMAIN:LOGIN_REQUIRED' : 'DOMAIN:NOT_FOUND');
            return judgeSubmission(db, { id: req.params.id, ...body, group: body.groupId, time: serverNow() }, owner.session);
        });
        if (!pending)
            return fail(req, reply, 503, 'BUSY', '老師判分正在排隊，請稍後重試');
        try {
            return await pending;
        }
        catch (error) {
            return operationFailure(req, reply, error);
        }
    });
}
