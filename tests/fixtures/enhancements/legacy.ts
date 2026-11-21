import Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const releasedMigrations = ['001-core', '002-scoring-priority', '003-teacher-onboarding', '004-remaining-bonus'] as const

/** A historical database, intentionally independent of the current migration registry. */
export function legacyDatabase(version: 1 | 2 | 3 | 4 = 4, path = ':memory:') {
  const db = new Database(path)
  db.pragma('foreign_keys = ON')
  db.exec('CREATE TABLE schema_migration(id TEXT PRIMARY KEY,checksum TEXT NOT NULL,applied_at INTEGER NOT NULL)')
  for (const id of releasedMigrations.slice(0, version)) {
    const sql = readFileSync(new URL(`../../../apps/server/db/${id}.sql`, import.meta.url), 'utf8')
    db.transaction(() => {
      db.exec(sql)
      db.prepare('INSERT INTO schema_migration VALUES (?,?,?)').run(id, createHash('sha256').update(sql).digest('hex'), 1)
    })()
  }
  return db
}
