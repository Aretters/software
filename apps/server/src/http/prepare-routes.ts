import { registerStudentSessionRoute } from './session-routes.ts';
import { ownedActivity } from '../auth/activity-owner.ts';
import { registerTeacherAuthRoutes } from './teacher-auth-routes.ts';
import { record, textName, uuid } from '../auth/validation.ts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { joinActivity } from '../activity/prepare.ts';
import { cookie, getSession } from '../auth/session.ts';
import type { ClassroomDatabase } from '../db/writer.ts';
import { ReceiveQueue } from '../admission/fifo.ts';
import { registerTeachingRoutes } from './teaching-routes.ts';
import { joinClassroom,registerGroupRoutes } from './group-routes.ts';
export function fail(request: FastifyRequest, reply: FastifyReply, status: number, code: string, message: string) {
    if (status === 429 || status === 503)
        reply.header('Retry-After', '1');
    return reply.code(status).send({ code, message, requestId: request.id });
}
function sourceLimit(limit: number) {
    const counters = new Map<string, number>();
    let nextWindow = 0;
    return (ip: string) => {
        const now = Date.now();
        if (now >= nextWindow) {
            counters.clear();
            nextWindow = now + 60000;
        }
        if (!counters.has(ip) && counters.size >= 2000)
            return false;
        const count = counters.get(ip) ?? 0;
        if (count >= limit)
            return false;
        counters.set(ip, count + 1);
        return true;
    };
}
export function registerPrepareRoutes(apps: {
    teacher: FastifyInstance;
    student: FastifyInstance;
}, db: ClassroomDatabase, auth: {
    username: string;
    passwordHash: string;
}, classroomQueue = new ReceiveQueue()) {
    registerTeachingRoutes(apps,db,classroomQueue);
    registerGroupRoutes(apps.teacher,db,classroomQueue);
    registerTeacherAuthRoutes(apps.teacher, db, auth);
    registerStudentSessionRoute(apps.student, db);
    apps.teacher.addHook('preHandler', async (request, reply) => {
        if (request.url.startsWith('/teacher/') && request.query && Object.keys(request.query as object).some(key => !((request.url.split('?')[0] === '/teacher/session' && key === 'activityId') || (/\/(?:replay|clusters)$/.test(request.url.split('?')[0]) && ['questionNo','match'].includes(key)) || (/\/(?:questions|previous-score-sources|grading-batches)$|^\/teacher\/history$/.test(request.url.split('?')[0])&&['limit','cursor'].includes(key)) || (/\/(?:progress|judgment-audit)$/.test(request.url.split('?')[0])&&key==='questionNo'))))
            return fail(request, reply, 400, 'INVALID_QUERY', '此操作不接受額外查詢欄位');
        const match = /^\/teacher\/activities\/([^/?]+)(?:\/|$)/.exec(request.url);
        if (!match)
            return;
        // Critical commands authenticate inside their shared FIFO to preserve receipt order.
        if (/\/(?:start|end|judgments)$|\/(?:rounds|units)\/(?:open|close)$/.test(request.url.split('?')[0]))
            return;
        const result = await ownedActivity(db, request, match[1], request.method === 'GET' || /\/grading-batches(?:\/[^/]+\/undo)?$/.test(request.url.split('?')[0]));
        if (result.status !== 200)
            return fail(request, reply, result.status, 'ACTIVITY_ACCESS', result.status === 401 ? '請先登入老師帳號' : result.status === 400 ? '活動識別格式不正確' : '找不到這場活動');
        if (request.method === 'POST') {
            if (/\/(?:questions|questions\/bulk|password-reset|grading-batches|display\/pause|display\/release)$/.test(request.url.split('?')[0])||/\/grading-batches\/[^/]+\/undo$/.test(request.url.split('?')[0])) return;
            const action = request.url.split('?')[0].split('/').at(-1);
            const keys = action === 'export-recovery' ? ['operationId','requestId'] : action==='export'?['expectedResultRevision','requestId']:action === 'import' ? ['spreadsheetId', 'sheetName', 'expectedCount', 'preview', 'replace', 'mode', 'previewToken'] : request.url.includes('/rounds/') ? ['questionNo', 'requestId', 'expectedRevision'] : [];
            if (!record(request.body, keys))
                return fail(request, reply, 400, 'INVALID_INPUT', '輸入包含不支援的欄位，請重新送出');
        }
    });
    const joinAllowed = sourceLimit(120);
    apps.teacher.post('/teacher/activities', async (request, reply) => {
        const session = await getSession(db, request, 'teacher');
        if (!session?.teacher_id)
            return fail(request, reply, 401, 'LOGIN_REQUIRED', '請先登入老師帳號');
        // 008: a Google account that is only a teaching assistant has no teacher grant and cannot create activities.
        const [assistantOnly] = await db.execute<[{ n: number } | undefined]>([{ sql: "SELECT 1 AS n FROM teacher t JOIN teacher_identity ti ON ti.teacher_id=t.id WHERE t.id=? AND substr(t.username_normalized,1,7)='google_' AND NOT EXISTS(SELECT 1 FROM teacher_grant g WHERE g.identity_id=ti.identity_id)", params: [session.teacher_id], mode: 'get' }]);
        if (assistantOnly) return fail(request, reply, 403, 'TEACHER_GRANT_REQUIRED', '助教帳號不能建立活動，請由授課老師建立');
        const body = record(request.body, ['name', 'requestId', 'profile', 'durationSeconds', 'rulesVersion', 'rulesEdition']);
        const name = textName(body?.name, 80);
        if (!name || !uuid(body?.requestId))
            return fail(request, reply, 400, 'INVALID_ACTIVITY', '請輸入 1 至 80 字的活動名稱及有效建立操作識別');
        const pending = classroomQueue.enqueue('teacher', () => db.operation<Record<string, unknown>>('classroom-create', { body, actor: session }));
        if (!pending) return fail(request, reply, 503, 'BUSY', '建立活動正在排隊，請稍後重試');
        try {
            const { replayed, ...result } = await pending;
            return reply.code(replayed ? 200 : 201).send(result);
        } catch (error) {
            const code = error instanceof Error && error.message.startsWith('DOMAIN:') ? error.message.slice(7) : 'CREATE_UNAVAILABLE';
            const statuses:Record<string,number>={REQUEST_CONFLICT:409,CREATE_INTENT_UNVERIFIABLE:409,LOGIN_REQUIRED:401,TEACHER_GRANT_REQUIRED:403,INVALID_ACTIVITY:400,INVALID_RULES:400,INVALID_TIMER:400,NEW_ACTIVITY_RULES_REQUIRED:400};
            const messages:Record<string,string>={NEW_ACTIVITY_RULES_REQUIRED:'新活動只支援第2版規則',REQUEST_CONFLICT:'此操作識別已用於其他設定，請明確建立新操作',CREATE_INTENT_UNVERIFIABLE:'無法核對原建立內容，請從既有清單開啟活動',LOGIN_REQUIRED:'登入已失效，請重新登入',TEACHER_GRANT_REQUIRED:'請先取得教師資格'};
            return fail(request,reply,statuses[code]??503,code,messages[code]??'請檢查活動欄位或稍後重試');
        }
    });
    apps.teacher.get('/teacher/activities', async (request, reply) => {
        const session = await getSession(db, request, 'teacher');
        if (!session?.teacher_id)
            return fail(request, reply, 401, 'LOGIN_REQUIRED', '請先登入老師帳號');
        const [activities] = await db.execute([{ sql: 'SELECT id AS activityId,name,activity_code AS activityCode,phase,revision,mode,course_id AS courseId FROM activity WHERE owner_teacher_id=? OR EXISTS(SELECT 1 FROM course_staff s JOIN teacher_identity ti ON ti.identity_id=s.identity_id WHERE s.course_id=activity.course_id AND ti.teacher_id=?) ORDER BY rowid DESC', params: [session.teacher_id, session.teacher_id], mode: 'all' }]);
        return { activities };
    });
    apps.student.post('/student/activities/join', async (request, reply) => {
        if (!joinAllowed(request.ip))
            return fail(request, reply, 429, 'RATE_LIMIT', '嘗試次數過多，請稍後再試');
        const body = request.body as {
            activityCode?: unknown;
            groupName?: unknown;
        } | undefined;
        if (typeof body?.activityCode !== 'string' || !/^\d{6}$/.test(body.activityCode)) {
            return fail(request, reply, 400, 'INVALID_CODE', '請輸入 6 位活動代碼');
        }
        const groupName = typeof body.groupName === 'string' ? body.groupName.trim() : '';
        if (!groupName || Array.from(groupName).length > 48 || /[\p{Cc}]/u.test(groupName)) {
            return fail(request, reply, 400, 'INVALID_GROUP', '請輸入 1 至 48 字的有效組名');
        }
        const [candidates] = await db.execute<[{id:string;rules_version:string|null}[]]>([{ sql: "SELECT a.id,r.rules_version FROM activity a LEFT JOIN activity_rules r ON r.activity_id=a.id WHERE a.activity_code=? AND a.phase IN ('prepare','answer')", params: [body.activityCode], mode: 'all' }]);
        if(candidates.length>1)return fail(request,reply,409,'AMBIGUOUS_CODE','活動代碼對應多場活動，請老師重新確認代碼');
        if(candidates[0]?.rules_version)return joinClassroom(request,reply,db,classroomQueue,candidates[0].id,body.activityCode,groupName);
        const { joined, found, token } = await joinActivity(db, body.activityCode, groupName);
        if (!joined)
            return found
                ? fail(request, reply, 409, 'JOIN_CLOSED', '活動已開始，無法加入')
                : fail(request, reply, 400, 'INVALID_CODE', '找不到此活動代碼，請向老師確認');
        return reply.header('Set-Cookie', cookie('student', token)).code(201).send({ ...joined, groupName });
    });
}
