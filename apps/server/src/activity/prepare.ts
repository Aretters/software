import { randomInt, randomUUID } from 'node:crypto';
import { createToken } from '../auth/session.ts';
import type { ClassroomDatabase } from '../db/writer.ts';
export type BonusProfile = 'base' | 'extended';
/** 新活動預設採 extended（剩餘加分規則）；base 保留 002 逐題計分規則，供回歸測試與舊流程使用。 */
export async function createActivity(db: ClassroomDatabase, teacherId: string, name: string, requestId: string, profile: BonusProfile = 'extended') {
    const activityId = randomUUID();
    for (let attempt = 0; attempt < 10; attempt++) {
        const activityCode = String(randomInt(1000000)).padStart(6, '0');
        const [prior, inserted, , result] = await db.execute<[
            {
                name: string;
            } | undefined,
            {
                changes: number;
            },
            unknown,
            {
                activityId: string;
                activityCode: string;
                name: string;
                phase: string;
                mode: string;
                profile: BonusProfile;
            } | undefined
        ]>([
            { sql: 'SELECT name FROM create_operation WHERE teacher_id=? AND request_id=?', params: [teacherId, requestId], mode: 'get' },
            { sql: `INSERT INTO activity(id,activity_code,name,owner_teacher_id,mode,bonus_profile)
       SELECT ?,?,?,?,'scoring-priority',? WHERE NOT EXISTS(SELECT 1 FROM create_operation WHERE teacher_id=? AND request_id=?) ON CONFLICT DO NOTHING`, params: [activityId, activityCode, name, teacherId, profile, teacherId, requestId] },
            { sql: `INSERT INTO create_operation SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM activity WHERE id=?) ON CONFLICT DO NOTHING`, params: [teacherId, requestId, name, activityId, Date.now(), activityId] },
            { sql: `SELECT a.id AS activityId,a.activity_code AS activityCode,a.name,a.phase,a.mode,a.bonus_profile AS profile FROM create_operation o JOIN activity a ON a.id=o.activity_id WHERE o.teacher_id=? AND o.request_id=?`, params: [teacherId, requestId], mode: 'get' },
        ], true);
        if (prior && prior.name !== name)
            return 'conflict' as const;
        if (result)
            return { ...result, replayed: !inserted.changes };
    }
    return undefined;
}
export async function joinActivity(db: ClassroomDatabase, activityCode: string, groupName: string) {
    const id = randomUUID();
    const session = createToken();
    const [, , joined, found] = await db.execute<[
        unknown,
        unknown,
        {
            activityId: string;
            groupId: string;
        } | undefined,
        {
            phase: string;
        } | undefined
    ]>([
        {
            sql: `INSERT INTO activity_group(activity_id, id, display_name, normalized_name)
        SELECT id, ?, ?, ? FROM activity WHERE activity_code = ? AND phase = 'prepare'
        ON CONFLICT(activity_id, normalized_name) DO NOTHING`,
            params: [id, groupName, groupName, activityCode],
        },
        {
            sql: `INSERT INTO session(token_hash, role, expires_at, activity_id, group_id)
        SELECT ?, 'student', ?, a.id, g.id FROM activity a JOIN activity_group g ON g.activity_id = a.id
        WHERE a.activity_code = ? AND a.phase = 'prepare' AND g.normalized_name = ?`,
            params: [session.hash, session.expires, activityCode, groupName],
        },
        {
            sql: 'SELECT activity_id AS activityId, group_id AS groupId FROM session WHERE token_hash = ?',
            params: [session.hash],
            mode: 'get',
        },
        { sql: 'SELECT phase FROM activity WHERE activity_code = ? LIMIT 1', params: [activityCode], mode: 'get' },
    ], true);
    return { joined, found, token: session.token };
}
