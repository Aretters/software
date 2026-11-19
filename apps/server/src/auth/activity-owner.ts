import type { FastifyRequest } from 'fastify';
import type { ClassroomDatabase } from '../db/writer.ts';
import { getSession } from './session.ts';
export async function ownedActivity(db: ClassroomDatabase, request: FastifyRequest, id: string) {
    const session = await getSession(db, request, 'teacher');
    if (!session?.teacher_id)
        return { status: 401 as const };
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id))
        return { status: 400 as const };
    const [activity] = await db.execute([{ sql: 'SELECT id FROM activity WHERE id=? AND owner_teacher_id=?', params: [id, session.teacher_id], mode: 'get' }]);
    return activity ? { status: 200 as const, session } : { status: 404 as const };
}
