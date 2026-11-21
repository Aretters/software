import { expect, test } from 'vitest'
import { createHash } from 'node:crypto'
import { enhancementFixture } from '../fixtures/enhancements/scenarios'
import { applyMigrations } from '../../apps/server/src/db/migrations'
import { studentProof, teacherProof } from '../../apps/server/src/activity/rules'
import { commandEnvelope, canonicalDigest, replayReceipt } from '../../apps/server/src/http/teaching-routes'

test('new teacher commands reject other owners, missing and revoked sessions', () => {
  const f = enhancementFixture()
  try {
    applyMigrations(f.db)
    const token = createHash('sha256').update('teacher-fixture').digest('hex')
    f.db.prepare("INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',?,'owner')").run(token, 4_000_000_000_000)
    const actor = { token_hash: token, teacher_id: 'owner' }
    expect(teacherProof(f.db, 'fixture', actor).teacherId).toBe('owner')
    expect(() => teacherProof(f.db, 'fixture', { ...actor, teacher_id: 'other-owner' })).toThrow('LOGIN_REQUIRED')
    expect(() => teacherProof(f.db, 'other-activity', actor)).toThrow('NOT_FOUND')
    f.db.prepare('DELETE FROM session WHERE token_hash=?').run(token)
    expect(() => teacherProof(f.db, 'fixture', actor)).toThrow('LOGIN_REQUIRED')
  } finally { f.close() }
})

test('new student proof binds exact activity, group and current credential revision', () => {
  const f = enhancementFixture()
  try {
    applyMigrations(f.db)
    f.db.prepare("INSERT INTO group_credential VALUES ('fixture','A','fixture-hash',1,1,1,NULL)").run()
    const session = f.db.prepare("SELECT token_hash FROM session WHERE group_id='A' LIMIT 1").get() as { token_hash: string }
    f.db.prepare('INSERT INTO student_session_guard VALUES (?,1,?)').run(session.token_hash, 'generation')
    expect(() => studentProof(f.db, 'fixture', 'A', session.token_hash)).not.toThrow()
    expect(() => studentProof(f.db, 'fixture', 'B', session.token_hash)).toThrow('LOGIN_REQUIRED')
    f.db.prepare("UPDATE group_credential SET credential_revision=2 WHERE activity_id='fixture' AND group_id='A'").run()
    expect(() => studentProof(f.db, 'fixture', 'A', session.token_hash)).toThrow('LOGIN_REQUIRED')
  } finally { f.close() }
})

test('command envelopes reject unknown fields, noninteger revisions and invalid UUIDs; digest is canonical', () => {
  const requestId = '00000000-0000-4000-8000-000000000001'
  expect(commandEnvelope({ requestId, expectedRevision: 0 }, [])).toEqual({ requestId, expectedRevision: 0 })
  for (const input of [{ requestId, expectedRevision: '0' }, { requestId, expectedRevision: -1 }, { requestId, expectedRevision: 0, secret: 'unexpected' }, { requestId: 'bad', expectedRevision: 0 }]) {
    expect(commandEnvelope(input, [])).toBeUndefined()
  }
  expect(canonicalDigest({ b: 2, a: 1 })).toBe(canonicalDigest({ a: 1, b: 2 }))
  expect(canonicalDigest({ a: 1 })).not.toBe(canonicalDigest({ a: 2 }))
})

test('receipts return only the same operation and actor digest; changed intent is rejected', () => {
  const f = enhancementFixture()
  try {
    applyMigrations(f.db)
    f.db.prepare("INSERT INTO operation_receipt VALUES ('fixture','request','classroom:owner:rules','digest','{\"ok\":true}')").run()
    expect(replayReceipt(f.db, 'fixture', 'request', 'classroom:owner:rules', 'digest')).toEqual({ ok: true })
    expect(() => replayReceipt(f.db, 'fixture', 'request', 'classroom:other:rules', 'digest')).toThrow('REQUEST_CONFLICT')
    expect(() => replayReceipt(f.db, 'fixture', 'request', 'classroom:owner:rules', 'changed')).toThrow('REQUEST_CONFLICT')
  } finally { f.close() }
})
