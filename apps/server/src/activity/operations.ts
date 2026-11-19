import type { ClassroomDatabase } from '../db/writer.ts';
import type { Session } from '../auth/session.ts';
export function runOperation<T>(db: ClassroomDatabase, kind: string, data: Record<string, unknown>, actor?: Session) {
    return db.operation<T>(kind, { ...data, ...(actor ? { actor: { teacher_id: actor.teacher_id, token_hash: actor.token_hash } } : {}) });
}
