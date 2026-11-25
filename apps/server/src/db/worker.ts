import { extendedView } from '../activity/extended-view.ts';
import { createClassroomActivity } from '../activity/teaching-engine.ts';
import { teachingQuery } from '../activity/teaching-query.ts';
import type {Session} from '../auth/session.ts';
import { recoverExports } from '../sheets/export-state.ts';
import { displayWorkerOperation, recoverDisplay } from '../sheets/display-plan.ts';
import { identityOperation } from '../identity/membership.ts';
import { resultsSnapshot } from '../activity/results-resolver.ts';
import { scoringOperation } from '../activity/engine.ts';
import { courseOperation } from '../courses/courses.ts';
import { applyMigrations } from './migrations.ts';
import { parentPort, workerData } from 'node:worker_threads';
import Database from 'better-sqlite3';
import type { Statement } from './writer.ts';
const { path, exclusive } = workerData as { path: string; exclusive: boolean };
const db = new Database(path);
// 雲端網路檔案系統上避免 WAL 共享記憶體檔，單一程序獨占資料庫。
if (exclusive)
    db.pragma('locking_mode = EXCLUSIVE');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 1000');
applyMigrations(db);
recoverExports(db);
recoverDisplay(db);
parentPort!.on('message', ({ id, statements = [], transaction, operation, payload = {} }: {
    id: number;
    statements?: Statement[];
    transaction: boolean;
    operation?: string;
    payload?: Record<string, unknown>;
}) => {
    if (operation === '__close') {
        db.close();
        parentPort!.postMessage({ id, result: [] });
        parentPort!.close();
        return;
    }
    const execute = () => statements.map(({ sql, params = [], mode, expectChanges }) => {
        const statement = db.prepare(sql);
        if (mode === 'get')
            return statement.get(...params);
        if (mode === 'all')
            return statement.all(...params);
        const result = statement.run(...params);
        if (expectChanges !== undefined && result.changes !== expectChanges) {
            throw new Error('Unexpected number of affected rows');
        }
        return result;
    });
    try {
        if (operation === 'classroom-query') {
            parentPort!.postMessage({ id, result: [teachingQuery(db,String(payload.kind),payload)] });
            return;
        }
        if (operation === 'course') {
            parentPort!.postMessage({ id, result: [courseOperation(db, String(payload.kind), payload)] });
            return;
        }
        if (operation === 'identity') {
            parentPort!.postMessage({ id, result: [identityOperation(db, String(payload.kind), payload)] });
            return;
        }
        if (operation === 'display-worker') {
            parentPort!.postMessage({ id, result: [displayWorkerOperation(db, String(payload.kind), payload)] });
            return;
        }
        if (operation === 'classroom-create') {
            parentPort!.postMessage({ id, result: [createClassroomActivity(db, payload)] });
            return;
        }
        const result = operation === 'extended-view' ? [extendedView(db,String(payload.id),payload.session as Session)] : operation === 'cluster-snapshot' ? [db.transaction(()=>{const a=db.prepare('SELECT owner_teacher_id,revision,result_revision FROM activity WHERE id=?').get(String(payload.id)) as {owner_teacher_id:string;revision:number;result_revision:number}|undefined;if(!a||a.owner_teacher_id!==payload.teacherId)throw Error('DOMAIN:NOT_FOUND');const v=db.prepare('SELECT submission_revision FROM question_submission_version WHERE activity_id=? AND question_no=?').get(String(payload.id),String(payload.questionNo)) as {submission_revision:number}|undefined;if(!v)throw Error('DOMAIN:NOT_FOUND');const round=db.prepare('SELECT COALESCE(u.revision,r.revision,0) AS revision FROM question_round r LEFT JOIN question_unit u ON u.activity_id=r.activity_id AND u.id=r.unit_id WHERE r.activity_id=? AND r.question_no=?').get(String(payload.id),String(payload.questionNo)) as {revision:number}|undefined;return {unitRevision:round?.revision??0,activityRevision:a.revision,resultRevision:a.result_revision,submissionRevision:v.submission_revision,answers:db.prepare('SELECT group_id AS groupId,answer_text AS answerText,receipt_seq AS receiptSeq FROM submission WHERE activity_id=? AND question_no=? ORDER BY receipt_seq').all(String(payload.id),String(payload.questionNo))}})()] : operation === 'results-snapshot' ? [resultsSnapshot(db, String(payload.id ?? ''), String(payload.teacherId ?? ''))] : operation ? [scoringOperation(db, operation, payload)] : transaction ? db.transaction(execute).immediate() : execute();
        parentPort!.postMessage({ id, result });
    }
    catch (error) {
        const code = (error as {
            code?: string;
        }).code;
        parentPort!.postMessage({ id, error: error instanceof Error && error.message.startsWith('DOMAIN:') ? error.message : code?.startsWith('SQLITE_CONSTRAINT') ? code : '資料庫操作失敗' });
    }
});
