import type { FastifyInstance } from 'fastify';
import type { ClassroomDatabase } from '../db/writer.ts';
import { getSession } from '../auth/session.ts';
import { fail } from './prepare-routes.ts';
export function registerStudentSessionRoute(student: FastifyInstance, db: ClassroomDatabase) {
    student.get('/student/session', async (req, reply) => {
        if (Object.keys(req.query as object).length)
            return fail(req, reply, 400, 'INVALID_QUERY', '組別由登入狀態決定，不接受指定組別');
        const session = await getSession(db, req, 'student');
        if (!session)
            return fail(req, reply, 401, 'JOIN_REQUIRED', '請先加入活動');
        const [joined] = await db.execute([{ sql: 'SELECT a.id AS activityId,a.mode,g.id AS groupId,g.display_name AS groupName FROM activity a JOIN activity_group g ON g.activity_id=a.id WHERE a.id=? AND g.id=?', params: [session.activity_id, session.group_id], mode: 'get' }]);
        if (!joined)
            return fail(req, reply, 401, 'JOIN_REQUIRED', '請重新加入活動');
        return joined;
    });
}
