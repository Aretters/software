import { registerUnitRoutes } from './http/unit-routes.ts';
import { registerBonusRoutes } from './http/bonus-routes.ts';
import { registerDeadlineRoutes } from './http/deadline-routes.ts';
import { DeadlineScheduler } from './activity/deadline-scheduler.ts';
import { registerRoundRoutes } from './http/round-routes.ts';
import { registerScoringRoutes } from './http/scoring-routes.ts';
import { TeacherSheetsClients } from './sheets/teacher-clients.ts';
import { mkdir, readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { dirname, resolve } from 'node:path';
import { registerEndRoute } from './http/end-route.ts';
import { registerExportRoute } from './sheets/export-route.ts';
import { ReceiveQueue } from './admission/fifo.ts';
import { registerLiveRoutes } from './http/live-routes.ts';
import { registerViewRoutes } from './http/view-routes.ts';
import { ClassroomDatabase } from './db/writer.ts';
import { createEntries } from './http/bootstrap.ts';
import { registerPrepareRoutes } from './http/prepare-routes.ts';
import { GoogleSheets } from './sheets/client.ts';
import { registerImportRoutes } from './sheets/import-route.ts';
import { DesktopSheetsOAuth } from './sheets/oauth.ts';
function port(name: string, fallback: number) {
    const value = Number(process.env[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1024 || value > 65535)
        throw new Error(`${name} 必須是 1024 至 65535 的連接埠`);
    return value;
}
async function start() {
    const studentHost = process.env.STUDENT_HOST ?? '127.0.0.1';
    if (!isIP(studentHost) || studentHost === '0.0.0.0' || studentHost === '::') {
        throw new Error('STUDENT_HOST 必須是明確的本機或教室區網 IP');
    }
    const database = resolve(process.env.DATABASE_PATH ?? 'data/classroom.sqlite');
    await mkdir(dirname(database), { recursive: true });
    const db = new ClassroomDatabase(database);
    const auth = { username: process.env.TEACHER_USERNAME ?? '', passwordHash: process.env.TEACHER_PASSWORD_HASH ?? '' };
    const clients = new TeacherSheetsClients(process.env.SHEETS_ALLOWED_SPREADSHEET_IDS ?? '');
    const oauth = new DesktopSheetsOAuth();
    const sheets = new GoogleSheets(oauth, process.env.SHEETS_ALLOWED_SPREADSHEET_IDS ?? '');
    const bundle = new URL('../../web/dist/', import.meta.url);
    const teacherPort = port('TEACHER_PORT', 4173);
    const studentPort = port('STUDENT_PORT', 4174);
    // 開始、送答、結束與自動到期共用同一個 FIFO（E-11 自動結束不得越過已入列答案）。
    const queue = new ReceiveQueue();
    const deadlines = new DeadlineScheduler(db, queue);
    const entries = createEntries({ teacherPort, studentPort, studentHost }, (apps) => {
        registerPrepareRoutes(apps, db, auth);
        registerLiveRoutes(apps, db, queue);
        registerRoundRoutes(apps.teacher, db, queue);
        registerScoringRoutes(apps.teacher, db, queue);
        registerEndRoute(apps.teacher, db, queue);
        registerExportRoute(apps.teacher, db, sheets, clients);
        registerViewRoutes(apps, db);
        registerBonusRoutes(apps, db);
        registerUnitRoutes(apps, db, queue);
        registerDeadlineRoutes(apps.teacher, db);
        registerImportRoutes(apps.teacher, db, oauth, sheets, resolve(process.env.SHEETS_OAUTH_CLIENT_PATH ?? 'credentials/google-oauth-client.json'), clients);
        const address = studentHost.includes(':') ? `[${studentHost}]` : studentHost;
        const render = async () => (await readFile(new URL('index.html', bundle), 'utf8')).replace('<div id="root">', `<div id="root" data-teacher-url="http://127.0.0.1:${teacherPort}/teacher" data-student-url="http://${address}:${studentPort}/student">`);
        apps.teacher.get('/', async (_, reply) => reply.type('text/html; charset=utf-8').send(await render()));
        apps.teacher.get('/teacher', async (_, reply) => reply.type('text/html; charset=utf-8').send(await render()));
        apps.student.get('/', async (_, reply) => reply.type('text/html; charset=utf-8').send(await render()));
        apps.student.get('/student', async (_, reply) => reply.type('text/html; charset=utf-8').send(await render()));
        for (const app of [apps.teacher, apps.student]) {
            app.get<{
                Params: {
                    file: string;
                };
            }>('/assets/:file', async (request, reply) => {
                const { file } = request.params;
                if (!/^[\w-]+\.(css|js)$/.test(file))
                    return reply.code(404).send();
                const bytes = await readFile(new URL(`assets/${file}`, bundle)).catch(() => undefined);
                if (!bytes)
                    return reply.code(404).send();
                return reply.type(file.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8').send(bytes);
            });
        }
    });
    try {
        // 重啟前已到期的活動，在對外服務前先收斂為結果。
        await deadlines.sweep();
        await entries.listen();
        deadlines.start();
    }
    catch {
        await db.close();
        throw new Error('無法啟動師生入口，請檢查 IP 與連接埠是否已使用');
    }
    console.log(`老師：http://127.0.0.1:${teacherPort}；學生：http://${studentHost}:${studentPort}/student`);
    const close = async () => { await deadlines.stop(); await entries.close(); await db.close(); };
    process.once('SIGINT', () => { void close(); });
    process.once('SIGTERM', () => { void close(); });
}
start().catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
});
