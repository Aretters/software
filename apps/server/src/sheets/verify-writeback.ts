import { registerUnitRoutes } from '../http/unit-routes.ts';
import { registerScoringRoutes } from '../http/scoring-routes.ts';
import { registerBonusRoutes } from '../http/bonus-routes.ts';
import { registerRoundRoutes } from '../http/round-routes.ts';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ClassroomDatabase } from '../db/writer.ts';
import { ReceiveQueue } from '../admission/fifo.ts';
import { createEntries } from '../http/bootstrap.ts';
import { registerPrepareRoutes } from '../http/prepare-routes.ts';
import { registerLiveRoutes } from '../http/live-routes.ts';
import { registerEndRoute } from '../http/end-route.ts';
import { registerImportRoutes } from './import-route.ts';
import { registerExportRoute } from './export-route.ts';
import { GoogleSheets } from './client.ts';
import { parseGuidedNotes } from './import.ts';
import { DesktopSheetsOAuth } from './oauth.ts';
import { verifyClassroom } from './verify-classroom.ts';
async function verifyWriteback() {
    const ids = process.env.SHEETS_ALLOWED_SPREADSHEET_IDS ?? '';
    const approved = [...new Set(ids.split(',').map((id) => id.trim()).filter(Boolean))];
    if (approved.length !== 2)
        throw new Error('請設定兩份核准的試算表');
    const title = process.env.SHEETS_VERIFY_TAB ?? '學習單';
    const baseline = JSON.parse(await readFile(new URL('../../../../tests/fixtures/guided-notes/expected-mapping.json', import.meta.url), 'utf8'));
    const oauth = new DesktopSheetsOAuth();
    const manual = process.argv.slice(2).includes('--manual');
    console.log('請在本機瀏覽器完成 Google 授權。');
    await oauth.authorizeFromFile(resolve(process.env.SHEETS_OAUTH_CLIENT_PATH ?? 'credentials/google-oauth-client.json'), manual ? async (url) => { console.log(url.toString()); } : undefined);
    const sheets = new GoogleSheets(oauth, ids);
    const matches = new Set<string>();
    let target: {
        id: string;
        before: Awaited<ReturnType<GoogleSheets['read']>>;
    } | undefined;
    for (const id of approved) {
        const before = await sheets.read(id, title);
        const { questions } = parseGuidedNotes(before, 6);
        const layout = baseline.layouts.find(({ expectedTargets }: {
            expectedTargets: Record<string, string>;
        }) => questions.every(({ questionNo, cell }) => expectedTargets[questionNo] === cell));
        if (!layout || matches.has(layout.name))
            throw new Error('線上版面與驗收基線不符，停止寫入');
        matches.add(layout.name);
        if (layout.name === '單題版')
            target = { id, before };
    }
    if (!target || target.before.cells.G5 !== undefined)
        throw new Error('單題版 G5 必須原先為空白，才能用這個指令測試與清除');
    const { id, before } = target;
    // 006 選項須明確指定；預設仍是原 T033 舊活動契約。
    if (process.argv.slice(2).includes('--classroom'))
        return verifyClassroom(sheets, oauth, id, title, before);
    const db = new ClassroomDatabase(':memory:');
    const password = randomBytes(24).toString('base64url');
    const salt = randomBytes(16);
    const passwordHash = `scrypt:${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
    const queue = new ReceiveQueue();
    const entries = createEntries({ teacherPort: 4173, studentPort: 4174, studentHost: '127.0.0.1' }, (apps) => {
        registerPrepareRoutes(apps, db, { username: '驗收', passwordHash });
        registerLiveRoutes(apps, db, queue);
        registerRoundRoutes(apps.teacher, db, queue);
        registerUnitRoutes(apps,db,queue);registerScoringRoutes(apps.teacher,db,queue);registerBonusRoutes(apps,db);
        registerEndRoute(apps.teacher, db, queue);
        registerImportRoutes(apps.teacher, db, oauth, sheets, '');
        registerExportRoute(apps.teacher, db, sheets);
    });
    async function post(role: 'teacher' | 'student', path: string, payload: object, expected: number, cookie?: string, method:'POST'|'PUT'='POST') {
        const host = role === 'teacher' ? '127.0.0.1:4173' : '127.0.0.1:4174';
        const response = await entries[role].inject({ method, url: path, payload,
            headers: { host, origin: `http://${host}`, ...(cookie ? { cookie } : {}) } });
        if (response.statusCode !== expected)
            throw new Error(`${path.split('/').at(-1)}：${response.json().message ?? '失敗'}`);
        const issued = response.cookies[0];
        return { body: response.json(), cookie: issued ? `${issued.name}=${issued.value}` : undefined };
    }
    const testAnswer = `T033 測試 ${randomBytes(4).toString('hex')}`;
    let attempted = false, confirmed=false;
    try {
        const { cookie } = await post('teacher', '/teacher/session', { username: '驗收', password }, 200);
        const { body: activity } = await post('teacher', '/teacher/activities', { name: 'Sheets 寫回驗收', requestId: randomUUID() }, 201, cookie);
        await db.execute([{sql:"UPDATE activity SET bonus_profile='extended' WHERE id=?",params:[activity.activityId]}]);
        const teacher = `/teacher/activities/${activity.activityId}`;
        await post('teacher', teacher + '/import', { spreadsheetId: id, sheetName: title, expectedCount: 6 }, 200, cookie);
        const student = await post('student', '/student/activities/join', { activityCode: activity.activityCode, groupName: '驗收組' }, 201);
        const fallback=await post('student','/student/activities/join',{activityCode:activity.activityCode,groupName:'遞補驗收組'},201);
        await post('teacher', teacher + '/start', {}, 200, cookie);
        await post('teacher', teacher + '/units/open', { unitId: '1', expectedRevision: 0, requestId: randomUUID() }, 200, cookie);
        await post('student', `/student/activities/${activity.activityId}/batches`, {unitId:'1',requestId:randomUUID(),answers:[{ questionNo:'1',answerText:'首收判錯測試',wager:0 }]},200,student.cookie);
        await post('student', `/student/activities/${activity.activityId}/batches`, {unitId:'1',requestId:randomUUID(),answers:[{ questionNo:'1',answerText:testAnswer,wager:0 }]},200,fallback.cookie);
        await post('teacher',teacher+'/units/close',{unitId:'1',expectedRevision:1,requestId:randomUUID()},200,cookie);
        await post('teacher',teacher+'/judgments',{groupId:student.body.groupId,questionNo:'1',status:'incorrect',expectedRevision:0,requestId:randomUUID()},200,cookie,'PUT');
        await post('teacher',teacher+'/judgments',{groupId:fallback.body.groupId,questionNo:'1',status:'correct',expectedRevision:0,requestId:randomUUID()},200,cookie,'PUT');
        await post('teacher', teacher + '/end', {}, 200, cookie);
        const current = await sheets.read(id, title);
        assert.ok(JSON.stringify(current) === JSON.stringify(before), '寫回前工作表已變更，停止寫入');
        attempted = true;
        const result = await post('teacher', teacher + '/export', {expectedResultRevision:2,requestId:randomUUID()}, 200, cookie);
        assert.equal(result.body.status, 'success', '系統未能確認 Google 寫回，保持待查核，禁止盲目重試或還原');
        confirmed=true;
        const after = await sheets.read(id, title);
        assert.ok(after.cells.G5 === testAnswer, '沒有讀回預期的 G5 測試值');
        delete after.cells.G5;
        assert.ok(JSON.stringify(after) === JSON.stringify(before), '發現 G5 以外的有值儲存格或版面變更');
        console.log('單題版：送答、結束、寫回及讀回通過，只有 G5 改變。');
    }
    finally {
        try {
            if(attempted&&!confirmed)throw new Error('外部寫回結果不明，本指令未自動清除或重寫，請先查核舊寫入是否已終止');
            if (attempted) {
                const current = await sheets.read(id, title);
                if (current.cells.G5 === testAnswer)
                    await sheets.clear(id, title, 'G5');
                else if (current.cells.G5 !== undefined)
                    throw new Error('G5 有其他內容，未覆蓋，請手動核對');
                const restored = await sheets.read(id, title);
                assert.ok(JSON.stringify(restored) === JSON.stringify(before), '還原後的工作表與原始快照不一致，請核對單題版 G5');
                console.log('單題版 G5 已確認還原，分頁內容及合併範圍與原始快照一致。');
            }
        }
        finally {
            await entries.close();
            await db.close();
        }
    }
}
verifyWriteback().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : '寫回驗收失敗');
    process.exitCode = 1;
});
