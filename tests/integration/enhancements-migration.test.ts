import { expect, test } from 'vitest'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { applyMigrations } from '../../apps/server/src/db/migrations'
import { legacyDatabase } from '../fixtures/enhancements/legacy'
import { seedClassroom } from '../fixtures/enhancements/scenarios'

test('006 upgrades all four historical schemas idempotently without enrolling old activities', () => {
  for (const version of [1, 2, 3, 4] as const) {
    const db = legacyDatabase(version)
    try {
      if (version >= 3) db.prepare('INSERT INTO teacher VALUES (?,?,?,?,?,?,?,?)').run('historical-owner', '老師', 'old', 'old', 'local', 'fixture', 'active', 1)
      if (version >= 3) db.prepare("INSERT INTO activity(id,activity_code,owner_teacher_id) VALUES ('old','654321','historical-owner')").run()
      else db.prepare("INSERT INTO activity(id,activity_code) VALUES ('old','654321')").run()
      db.prepare("INSERT INTO activity_group VALUES ('old','group','原組','原組')").run()
      db.prepare("INSERT INTO question VALUES ('old','1','1',NULL,0,0,0,NULL)").run()
      db.prepare("INSERT INTO submission(activity_id,group_id,question_no,answer_text,received_at,receipt_seq) VALUES ('old','group','1','原答案',1,1)").run()
      const answer = db.prepare('SELECT answer_text,received_at,receipt_seq FROM submission').get()
      const checksums = db.prepare('SELECT id,checksum FROM schema_migration ORDER BY id').all()
      applyMigrations(db); applyMigrations(db)
      expect(db.prepare('SELECT id,checksum FROM schema_migration ORDER BY id').all().slice(0, version)).toEqual(checksums)
      expect(db.prepare('SELECT COUNT(*) AS n FROM schema_migration').get()).toEqual({ n: 7 }) // 001–004、006、007、008
      expect(db.prepare('SELECT COUNT(*) AS n FROM activity_rules').get()).toEqual({ n: 0 })
      expect(db.pragma('foreign_key_check')).toEqual([])
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
      expect(db.prepare('SELECT answer_text,received_at,receipt_seq FROM submission').get()).toEqual(answer)
    } finally { db.close() }
  }
})

test('006 preserves old submissions, judgments, ledger and both kinds of unknown blockers', () => {
  const db = seedClassroom(legacyDatabase())
  try {
    db.prepare("UPDATE activity SET spreadsheet_id='fake-sheet',sheet_id=0 WHERE id='fixture'").run()
    db.prepare("INSERT INTO submission VALUES ('fixture','A','1（1）','原答案',10,1,3)").run()
    db.prepare("INSERT INTO judgment VALUES ('fixture','A','1（1）','correct',1)").run()
    db.prepare("INSERT INTO score_entry VALUES ('fixture','A','1（1）',1,3,11,'old-request')").run()
    db.prepare("INSERT INTO export_attempt VALUES ('legacy-op','fixture','old-digest',12,'unknown')").run()
    db.prepare("INSERT INTO verified_export VALUES ('extended-op','fixture',1,0,?,999,1,'unknown','export-request','digest',12)").run('a'.repeat(64))
    const snapshot = ['question', 'submission', 'judgment', 'score_entry', 'question_submission_version'].map(table => db.prepare(`SELECT * FROM ${table}`).all())
    applyMigrations(db)
    expect(['question', 'submission', 'judgment', 'score_entry', 'question_submission_version'].map(table => db.prepare(`SELECT * FROM ${table}`).all())).toEqual(snapshot)
    expect(db.prepare('SELECT source_kind,source_id FROM sheet_destination_blocker ORDER BY source_kind').all()).toEqual([
      { source_kind: 'export_attempt', source_id: 'legacy-op' }, { source_kind: 'verified_export', source_id: 'extended-op' },
    ])
    expect(db.pragma('foreign_key_check')).toEqual([])
  } finally { db.close() }
})

test('006 allows null mapping, all-mode multi-open and answer-phase groups only for opted-in activities', () => {
  const db = seedClassroom(legacyDatabase())
  try {
    applyMigrations(db)
    db.prepare("INSERT INTO activity_rules(activity_id,opening_mode,priority_policy) VALUES ('fixture','all','none')").run()
    db.prepare("INSERT INTO question VALUES ('fixture','2','2',NULL,NULL,NULL,NULL,NULL)").run()
    expect(() => db.prepare("INSERT INTO question VALUES ('fixture','3','3',NULL,0,NULL,NULL,NULL)").run()).toThrow()
    for (const [id, ordinal] of [['1', 0], ['2', 1]] as const) db.prepare("INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES ('fixture',?,'single',?,?)").run(id, id, ordinal)
    db.prepare("UPDATE activity SET phase='answer' WHERE id='fixture'").run()
    db.prepare("UPDATE question_unit SET status='open' WHERE activity_id='fixture'").run()
    db.prepare("INSERT INTO activity_group VALUES ('fixture','late','晚來','晚來')").run()
    expect(() => db.prepare("UPDATE activity_rules SET opening_mode='sequential',priority_policy='lowest-current' WHERE activity_id='fixture'").run()).toThrow()
    expect(() => db.prepare("DELETE FROM activity_rules WHERE activity_id='fixture'").run()).toThrow()
    expect(db.pragma('foreign_key_check')).toEqual([])
  } finally { db.close() }
  const old = seedClassroom(legacyDatabase())
  try {
    applyMigrations(old)
    for (const [id, ordinal] of [['1', 0], ['2', 1]] as const) old.prepare("INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES ('fixture',?,'single',?,?)").run(id, id, ordinal)
    old.prepare("UPDATE activity SET phase='answer' WHERE id='fixture'").run()
    old.prepare("UPDATE question_unit SET status='open' WHERE id='1'").run()
    expect(() => old.prepare("UPDATE question_unit SET status='open' WHERE id='2'").run()).toThrow()
    expect(() => old.prepare("INSERT INTO activity_group VALUES ('fixture','late','晚來','晚來')").run()).toThrow()
  } finally { old.close() }
})

test('006 creates an on-disk backup and detects checksum drift; failed migrations roll back and restore FK', () => {
  const directory = mkdtempSync(join(tmpdir(), 'classroom-006-'))
  const db = seedClassroom(legacyDatabase(4, join(directory, 'fixture.sqlite')))
  try {
    applyMigrations(db)
    const backup = readdirSync(directory).find(name => name.includes('.before-enhancements-'))
    expect(backup).toBeDefined()
    const before = new Database(join(directory, backup!), { readonly: true })
    try { expect(before.prepare('SELECT COUNT(*) AS n FROM schema_migration').get()).toEqual({ n: 4 }) }
    finally { before.close() }
    expect(() => applyMigrations(db, [{ id: '007-fault', sql: 'CREATE TABLE rollback_probe(x); INSERT INTO does_not_exist VALUES(1);' }])).toThrow()
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name='rollback_probe'").get()).toBeUndefined()
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
    db.prepare("UPDATE schema_migration SET checksum='bad' WHERE id='006-classroom-enhancements'").run()
    expect(() => applyMigrations(db)).toThrow('遷移版本不符')
  } finally { db.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('006 DDL failure preserves the prior schema, rows and FK setting; retry can succeed', () => {
  const db = seedClassroom(legacyDatabase())
  try {
    const before = db.prepare('SELECT * FROM question').all()
    db.exec('CREATE TABLE question_rebuild_006(collision INTEGER)')
    expect(() => applyMigrations(db)).toThrow()
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(db.prepare('SELECT * FROM question').all()).toEqual(before)
    expect(db.prepare('SELECT COUNT(*) AS n FROM schema_migration').get()).toEqual({ n: 4 })
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name='activity_rules'").get()).toBeUndefined()
    db.exec('DROP TABLE question_rebuild_006')
    applyMigrations(db)
    expect(db.pragma('foreign_key_check')).toEqual([])
  } finally { db.close() }
})

test('006 guard cascades on session deletion and rejects invalid score states', () => {
  const db = seedClassroom(legacyDatabase())
  try {
    applyMigrations(db)
    const session = db.prepare("SELECT token_hash FROM session WHERE group_id='A' LIMIT 1").get() as { token_hash: string }
    db.prepare('INSERT INTO student_session_guard VALUES (?,1,?)').run(session.token_hash, 'fixture-generation')
    db.prepare('DELETE FROM session WHERE token_hash=?').run(session.token_hash)
    expect(db.prepare('SELECT COUNT(*) AS n FROM student_session_guard').get()).toEqual({ n: 0 })
    db.prepare("INSERT INTO submission VALUES ('fixture','A','1（1）','原答案',1,1,3)").run()
    expect(() => db.prepare("INSERT INTO score_component_state(activity_id,group_id,question_no,speed_score) VALUES ('fixture','A','1（1）',3)").run()).toThrow()
    expect(() => db.prepare("INSERT INTO score_component_state(activity_id,group_id,question_no,wager_score) VALUES ('fixture','A','1（1）',4)").run()).toThrow()
  } finally { db.close() }
})

test('006 copy constraint failure rolls the rebuild back without losing old rows or triggers', () => {
  const db = seedClassroom(legacyDatabase())
  try {
    // Fault fixture only: emulate a damaged historical row without altering released SQL.
    db.pragma('ignore_check_constraints = ON')
    db.prepare("INSERT INTO question VALUES ('fixture','bad','bad',NULL,0,4,1,NULL)").run()
    db.pragma('ignore_check_constraints = OFF')
    const before = db.prepare('SELECT * FROM question ORDER BY question_no').all()
    expect(() => applyMigrations(db)).toThrow()
    expect(db.prepare('SELECT * FROM question ORDER BY question_no').all()).toEqual(before)
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='question_version_init'").get()).toEqual({ name: 'question_version_init' })
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(db.prepare('SELECT COUNT(*) AS n FROM schema_migration').get()).toEqual({ n: 4 })
    db.prepare("DELETE FROM question WHERE question_no='bad'").run()
    applyMigrations(db)
    expect(db.pragma('foreign_key_check')).toEqual([])
  } finally { db.close() }
})
