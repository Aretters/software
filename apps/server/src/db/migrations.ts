import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
export function applyMigrations(db: Database.Database, additional: {
    id: string;
    sql: string;
}[] = []) {
    db.exec('CREATE TABLE IF NOT EXISTS schema_migration(id TEXT PRIMARY KEY,checksum TEXT NOT NULL,applied_at INTEGER NOT NULL)');
    const migrations = ['001-core', '002-scoring-priority', '003-teacher-onboarding', '004-remaining-bonus'].map(id => ({ id, sql: readFileSync(new URL(`../../db/${id}.sql`, import.meta.url), 'utf8') }));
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
        if (['002-scoring-priority', '003-teacher-onboarding', '004-remaining-bonus'].includes(id) && db.name !== ':memory:' && db.prepare("SELECT name FROM sqlite_master WHERE name='activity'").get()) {
            const destination = db.name + (id === '002-scoring-priority' ? '.before-scoring-' : id === '004-remaining-bonus' ? '.before-bonus-' : '.before-onboarding-') + Date.now() + '.sqlite';
            db.prepare('VACUUM INTO ?').run(destination);
        }
        db.transaction(() => { db.exec(sql); db.prepare('INSERT INTO schema_migration VALUES (?,?,?)').run(id, checksum, Date.now()); }).immediate();
    }
}
