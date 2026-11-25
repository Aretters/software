import { serverNow } from '../activity/clock.ts';
import { ownedActivity } from '../auth/activity-owner.ts';
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { activityView } from '../activity/views.ts';
import { getSession } from '../auth/session.ts';
import type { ClassroomDatabase } from '../db/writer.ts';
import { fail } from './prepare-routes.ts';
export function registerViewRoutes(apps: {
    teacher: FastifyInstance;
    student: FastifyInstance;
}, db: ClassroomDatabase) {
    for (const role of ['teacher', 'student'] as const) {
        let pending = 0;
        apps[role].get<{
            Params: {
                id: string;
            };
        }>(`/${role}/activities/:id/view`, async (request, reply) => {
            if (pending >= 96)
                return fail(request, reply, 503, 'BUSY', '暫時無法更新畫面');
            pending++;
            try {
                const session = await getSession(db, request, role);
                if (!session)
                    return fail(request, reply, 401, 'SESSION_REQUIRED', '請重新登入或加入活動');
                if (role === 'student' && session.activity_id !== request.params.id) {
                    return fail(request, reply, 403, 'WRONG_ACTIVITY', '無法查看其他活動');
                }
                if (role === 'teacher' && (await ownedActivity(db, request, request.params.id, true)).status !== 200)
                    return fail(request, reply, 404, 'NOT_FOUND', '找不到這場活動');
                const view = await activityView(db, request.params.id, session);
                if (!view)
                    return fail(request, reply, 404, 'NOT_FOUND', '找不到這場活動');
                const json = JSON.stringify(view);
                const etag = `"${createHash('sha256').update(role).update(json).digest('base64url')}"`;
                reply.header('ETag', etag).header('Cache-Control', 'private, no-cache').header('X-Server-Time', String(serverNow()));
                if (request.headers['if-none-match'] === etag)
                    return reply.code(304).send();
                return reply.type('application/json').send(json);
            }
            finally {
                pending--;
            }
        });
    }
}
