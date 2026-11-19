import { randomUUID } from 'node:crypto';
import type { ClassroomDatabase } from '../db/writer.ts';
export type Teacher = {
    id: string;
    displayName: string;
    username: string;
    passwordHash: string | null;
    credentialSource: 'local' | 'environment';
};
export async function findTeacher(db: ClassroomDatabase, normalized: string) {
    const [row] = await db.execute<[
        Teacher | undefined
    ]>([{ sql: `SELECT id,display_name AS displayName,username_display AS username,password_hash AS passwordHash,credential_source AS credentialSource FROM teacher WHERE username_normalized=? AND state='active'`, params: [normalized], mode: 'get' }]);
    return row;
}
export async function registerTeacher(db: ClassroomDatabase, name: string, username: string, hash: string) {
    const id = randomUUID();
    await db.execute([{ sql: `INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,password_hash,created_at) VALUES (?,?,?,?,'local',?,?)`, params: [id, name, username.toLowerCase(), username, hash, Date.now()] }]);
    return { id, displayName: name, username };
}
export function teacherSummary(teacher: Teacher) { return { id: teacher.id, displayName: teacher.displayName, username: teacher.username }; }
