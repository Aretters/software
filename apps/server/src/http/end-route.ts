import { teachingFailure } from './teaching-routes.ts';
import { record } from '../auth/validation.ts';
import { ownedActivity } from '../auth/activity-owner.ts';
import type { FastifyInstance } from 'fastify';
import { closeActivity } from '../activity/end.ts';
import type { ReceiveQueue } from '../admission/fifo.ts';
import { getSession } from '../auth/session.ts';
import type { ClassroomDatabase } from '../db/writer.ts';
import { fail } from './prepare-routes.ts';
export function registerEndRoute(teacher: FastifyInstance, db: ClassroomDatabase, queue: ReceiveQueue) {
    teacher.post<{
        Params: {
            id: string;
        };
    }>('/teacher/activities/:id/end', async (request, reply) => {
        if (!record(request.body, []))
            return fail(request, reply, 400, 'INVALID_INPUT', '結束活動不接受額外欄位');
        const action = queue.enqueue('teacher', async () => {
            const session = await getSession(db, request, 'teacher');
            if (!session)
                return undefined;
            const owner = await ownedActivity(db, request, request.params.id);
            if (owner.status !== 200)
                return 'forbidden' as const;
            return await closeActivity(db, request.params.id, session);
        });
        if (!action)
            return fail(request, reply, 503, 'BUSY', '老師操作正在排隊，請稍後重試');
        let ended: Awaited<typeof action>;
        try { ended=await action; } catch(error) { return teachingFailure(request,reply,error); }
        if (ended === undefined)
            return fail(request, reply, 401, 'LOGIN_REQUIRED', '請先登入老師帳號');
        if (ended === 'forbidden')
            return fail(request, reply, 404, 'NOT_FOUND', '找不到這場活動');
        if (!ended)
            return fail(request, reply, 409, 'WRONG_PHASE', '只能結束作答中的活動');
        return { phase: 'results' };
    });
}
