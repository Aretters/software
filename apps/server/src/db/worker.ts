import { scoringOperation } from '../activity/engine.ts';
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
        const result = operation ? [scoringOperation(db, operation, payload)] : transaction ? db.transaction(execute).immediate() : execute();
        parentPort!.postMessage({ id, result });
    }
    catch (error) {
        const code = (error as {
            code?: string;
        }).code;
        parentPort!.postMessage({ id, error: error instanceof Error && error.message.startsWith('DOMAIN:') ? error.message : code?.startsWith('SQLITE_CONSTRAINT') ? code : '資料庫操作失敗' });
    }
});
