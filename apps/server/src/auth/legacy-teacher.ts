import { randomUUID } from 'node:crypto';
import type { ClassroomDatabase } from '../db/writer.ts';
import { findTeacher } from './teacher.ts';
export async function legacyTeacher(db: ClassroomDatabase, username: string) {
    const normalized = username.toLowerCase();
    await db.execute([
        { sql: `INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,password_hash,created_at) VALUES (?,?,?,?,'environment',NULL,?) ON CONFLICT(username_normalized) DO NOTHING`, params: [randomUUID(), Array.from(username).slice(0,40).join(''), normalized, username, Date.now()] },
        { sql: `UPDATE activity SET owner_teacher_id=(SELECT id FROM teacher WHERE username_normalized=? AND credential_source='environment') WHERE owner_teacher_id IS NULL AND EXISTS(SELECT 1 FROM teacher WHERE username_normalized=? AND credential_source='environment')`, params: [normalized, normalized] },
    ], true);
    const teacher = await findTeacher(db, normalized);
    if (teacher?.credentialSource !== 'environment')
        throw new Error('原老師帳號與現有帳號衝突，請由原管理者確認設定');
    return teacher;
}
