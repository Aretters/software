import type { FastifyRequest } from 'fastify';
import type { ClassroomDatabase } from '../db/writer.ts';
import { getSession } from './session.ts';
export async function ownedActivity(db: ClassroomDatabase, request: FastifyRequest, id: string, allowAssistant = false) {
    const session = await getSession(db, request, 'teacher');
    if (!session?.teacher_id)
        return { status: 401 as const };
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id))
        return { status: 400 as const };
    // 008: a course's teaching assistant may read and grade (allowAssistant) but never manage the activity.
    const [activity] = await db.execute([{ sql: allowAssistant ? 'SELECT a.id FROM activity a WHERE a.id=? AND (a.owner_teacher_id=? OR EXISTS(SELECT 1 FROM course_staff s JOIN teacher_identity ti ON ti.identity_id=s.identity_id WHERE s.course_id=a.course_id AND ti.teacher_id=?))' : 'SELECT id FROM activity WHERE id=? AND owner_teacher_id=?', params: allowAssistant ? [id, session.teacher_id, session.teacher_id] : [id, session.teacher_id], mode: 'get' }]);
    return activity ? { status: 200 as const, session } : { status: 404 as const };
}
