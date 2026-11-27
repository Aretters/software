import { revokeRoleIntents } from './identity-routes.ts';
import type { FastifyInstance } from 'fastify';
import type { ClassroomDatabase } from '../db/writer.ts';
import { getSession,requestTokenHash,clearCookie } from '../auth/session.ts';
import {record} from '../auth/validation.ts';
import { fail } from './prepare-routes.ts';
export function registerStudentSessionRoute(student: FastifyInstance, db: ClassroomDatabase) {
    student.post('/student/logout',async(req,reply)=>{
        if(!record(req.body,[]))return fail(req,reply,400,'INVALID_INPUT','離開小組不接受額外欄位');
        revokeRoleIntents(req,'student');
        await db.execute([{sql:"DELETE FROM session WHERE token_hash=? AND role='student'",params:[requestTokenHash(req,'student')??'']}]);
        return reply.header('Set-Cookie',clearCookie('student')).code(204).send();
    });
    student.get('/student/session', async (req, reply) => {
        if (Object.keys(req.query as object).length)
            return fail(req, reply, 400, 'INVALID_QUERY', '組別由登入狀態決定，不接受指定組別');
        const session = await getSession(db, req, 'student');
        if (!session)
            return fail(req, reply, 401, 'JOIN_REQUIRED', '請先加入活動');
        const [joined] = await db.execute([{ sql: 'SELECT a.id AS activityId,a.course_id AS courseId,a.mode,g.id AS groupId,g.display_name AS groupName,(SELECT local_generation FROM student_session_guard WHERE token_hash=?) AS localGeneration FROM activity a JOIN activity_group g ON g.activity_id=a.id WHERE a.id=? AND g.id=?', params: [session.token_hash!,session.activity_id, session.group_id], mode: 'get' }]);
        if (!joined)
            return fail(req, reply, 401, 'JOIN_REQUIRED', '請重新加入活動');
        return joined;
    });
}
