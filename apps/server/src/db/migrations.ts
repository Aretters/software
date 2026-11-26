import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
export function applyMigrations(db: Database.Database, additional: {
    id: string;
    sql: string;
}[] = []) {
    db.exec('CREATE TABLE IF NOT EXISTS schema_migration(id TEXT PRIMARY KEY,checksum TEXT NOT NULL,applied_at INTEGER NOT NULL)');
    const migrations = ['001-core', '002-scoring-priority', '003-teacher-onboarding', '004-remaining-bonus', '006-classroom-enhancements', '007-openspec-parity', '008-course-accounts', '009-parity-review', '010-parity-limits'].map(id => ({ id, sql: readFileSync(new URL(`../../db/${id}.sql`, import.meta.url), 'utf8') }));
    for (const { id, sql } of [...migrations, ...additional].sort((a, b) => a.id.localeCompare(b.id))) {
        const checksum = createHash('sha256').update(sql).digest('hex');
        const prior = db.prepare('SELECT checksum FROM schema_migration WHERE id=?').get(id) as {
            checksum: string;
        } | undefined;
        if (prior) {
            if (prior.checksum !== checksum)
                throw new Error('資料庫遷移版本不符，請恢復正確版本');
            continue;
        }
        if (['002-scoring-priority', '003-teacher-onboarding', '004-remaining-bonus', '006-classroom-enhancements', '007-openspec-parity', '008-course-accounts', '009-parity-review', '010-parity-limits'].includes(id) && db.name !== ':memory:' && db.prepare("SELECT name FROM sqlite_master WHERE name='activity'").get()) {
            const destination = db.name + (id === '010-parity-limits' ? '.before-limits-' : id === '009-parity-review' ? '.before-parity2-' : id === '008-course-accounts' ? '.before-courses-' : id === '007-openspec-parity' ? '.before-parity-' : id === '006-classroom-enhancements' ? '.before-enhancements-' : id === '002-scoring-priority' ? '.before-scoring-' : id === '004-remaining-bonus' ? '.before-bonus-' : '.before-onboarding-') + Date.now() + '-' + randomUUID() + '.sqlite';
            db.prepare('VACUUM INTO ?').run(destination);
        }
        if (id === '006-classroom-enhancements') {
            if (db.inTransaction) throw new Error('資料庫遷移不可在既有交易中執行');
            if ((db.pragma('foreign_key_check') as unknown[]).length) throw new Error('資料庫外鍵驗證失敗，請先修復或恢復備份');
            const foreignKeys = db.pragma('foreign_keys', { simple: true });
            const before = JSON.stringify(db.prepare('SELECT * FROM question ORDER BY activity_id,question_no').all());
            try {
                db.pragma('foreign_keys = OFF');
                db.transaction(() => {
                    db.exec(sql);
                    if (before !== JSON.stringify(db.prepare('SELECT * FROM question ORDER BY activity_id,question_no').all()) || (db.pragma('foreign_key_check') as unknown[]).length) {
                        throw new Error('資料庫遷移資料核對失敗');
                    }
                    db.prepare('INSERT INTO schema_migration VALUES (?,?,?)').run(id, checksum, Date.now());
                }).immediate();
            } finally {
                db.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
            }
            if ((db.pragma('foreign_key_check') as unknown[]).length) throw new Error('資料庫遷移外鍵驗證失敗');
        } else {
            db.transaction(() => { db.exec(sql); db.prepare('INSERT INTO schema_migration VALUES (?,?,?)').run(id, checksum, Date.now()); }).immediate();
        }
    }
}
