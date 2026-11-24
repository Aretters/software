import { revokeRoleIntents } from './identity-routes.ts';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { ClassroomDatabase } from '../db/writer.ts';
import { AuthBusy, AuthLimits } from '../admission/auth-limits.ts';
import { record, textName, username, passwordValid } from '../auth/validation.ts';
import { checkPassword, hashPassword } from '../auth/password.ts';
import { findTeacher, registerTeacher, teacherSummary } from '../auth/teacher.ts';
import { legacyTeacher } from '../auth/legacy-teacher.ts';
import { clearCookie, cookie, createToken, getSession, requestTokenHash } from '../auth/session.ts';
import { fail } from './prepare-routes.ts';
export function registerTeacherAuthRoutes(app: FastifyInstance, db: ClassroomDatabase, auth: {
    username: string;
    passwordHash: string;
}) {
    const limits = new AuthLimits();
    const busy = (req: FastifyRequest, reply: FastifyReply) => fail(req, reply, 429, 'RATE_LIMIT', '嘗試次數過多，請稍後再試');
    app.post('/teacher/register', async (req, reply) => {
        if (!limits.allowed(req.ip))
            return busy(req, reply);
        const body = record(req.body, ['displayName', 'username', 'password', 'confirmPassword']);
        const name = textName(body?.displayName, 40), normalized = username(body?.username);
        if (!body || !name || !normalized || !passwordValid(body.password) || body.password !== body.confirmPassword)
            return fail(req, reply, 400, 'INVALID_REGISTRATION', '姓名需 1 至 40 字；帳號需 3 至 32 個英數字或底線；密碼需 8 至 128 字，並與確認密碼相同');
        if (normalized === auth.username.toLowerCase())
            return fail(req, reply, 409, 'ACCOUNT_UNAVAILABLE', '帳號不可使用，請選擇其他帳號');
        try {
            const hash = await limits.compute(() => hashPassword(body.password as string));
            const teacher = await registerTeacher(db, name, body.username as string, hash);
            return reply.code(201).send({ teacher, message: '註冊成功，請登入' });
        }
        catch (error) {
            if (error instanceof AuthBusy)
                return busy(req, reply);
            if (error instanceof Error && error.message.startsWith('SQLITE_CONSTRAINT'))
                return fail(req, reply, 409, 'ACCOUNT_UNAVAILABLE', '帳號不可使用，請選擇其他帳號');
            throw error;
        }
    });
    const login = async (req: FastifyRequest, reply: FastifyReply) => {
        if (!limits.allowed(req.ip))
            return busy(req, reply);
        const body = record(req.body, ['username', 'password']);
        const input = typeof body?.username === 'string' ? body.username.trim() : '';
        const normalized = username(input) || (input && input.toLowerCase() === auth.username.toLowerCase() ? input.toLowerCase() : undefined);
        if (!body || !normalized || !passwordValid(body.password))
            return fail(req, reply, 400, 'INVALID_LOGIN', '請輸入有效帳號及 8 至 128 字的密碼');
        let teacher = await findTeacher(db, normalized);
        const legacy = normalized === auth.username.toLowerCase() && Boolean(auth.passwordHash);
        try {
            const valid = await limits.compute(() => checkPassword(body.password as string, legacy ? auth.passwordHash : teacher?.credentialSource === 'local' ? teacher.passwordHash ?? '' : ''));
            if (!valid)
                return fail(req, reply, 401, 'INVALID_LOGIN', '帳號或密碼不正確');
            if (legacy)
                teacher = await legacyTeacher(db, auth.username);
            if (!teacher)
                return fail(req, reply, 401, 'INVALID_LOGIN', '帳號或密碼不正確');
            const session = createToken();
            await db.execute([
                { sql: "DELETE FROM session WHERE token_hash=? AND role='teacher'", params: [requestTokenHash(req, 'teacher') ?? ''] },
                { sql: `INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',?,?)`, params: [session.hash, session.expires, teacher.id] },
            ], true);
            return reply.header('Set-Cookie', cookie('teacher', session.token)).send({ authenticated: true, teacher: teacherSummary(teacher) });
        }
        catch (error) {
            if (error instanceof AuthBusy)
                return busy(req, reply);
            throw error;
        }
    };
    app.post('/teacher/login', login);
    // Backwards-compatible login endpoint; uses exactly the same identity validation.
    app.post('/teacher/session', login);
    app.get('/teacher/session', async (req, reply) => {
        const session = await getSession(db, req, 'teacher');
        if (!session?.teacher_id)
            return fail(req, reply, 401, 'LOGIN_REQUIRED', '請先登入老師帳號');
        const [teacher] = await db.execute([{ sql: 'SELECT id,display_name AS displayName,username_display AS username FROM teacher WHERE id=?', params: [session.teacher_id], mode: 'get' }]);
        const activityId = (req.query as {
            activityId?: unknown;
        }).activityId;
        if (activityId !== undefined) {
            if (typeof activityId !== 'string' || !/^[\w-]{1,64}$/.test(activityId))
                return fail(req, reply, 400, 'INVALID_ACTIVITY', '活動識別格式不正確');
            const [activity] = await db.execute([{ sql: 'SELECT id AS activityId,mode FROM activity WHERE id=? AND owner_teacher_id=?', params: [activityId, session.teacher_id], mode: 'get' }]);
            if (!activity)
                return fail(req, reply, 404, 'NOT_FOUND', '找不到這場活動');
            return { authenticated: true, teacher, activity };
        }
        return { authenticated: true, teacher };
    });
    app.post('/teacher/logout', async (req, reply) => {
        revokeRoleIntents(req, 'teacher');
        await db.execute([{ sql: "DELETE FROM session WHERE token_hash=? AND role='teacher'", params: [requestTokenHash(req, 'teacher') ?? ''] }]);
        return reply.header('Set-Cookie', clearCookie('teacher')).code(204).send();
    });
}
