import type Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { legacyDatabase } from './legacy'

export const imageCase = [
  { groupId: 'A', wager: 3, status: 'incorrect', wagerScore: -3, speedScore: 0, total: -3 },
  { groupId: 'B', wager: 0, status: 'correct', wagerScore: 0, speedScore: 4, total: 4 },
  { groupId: 'C', wager: 2, status: 'correct', wagerScore: 2, speedScore: 2, total: 4 },
  { groupId: 'D', wager: 1, status: 'correct', wagerScore: 1, speedScore: 1, total: 2 },
  { groupId: 'E', wager: 3, status: 'correct', wagerScore: 3, speedScore: 0, total: 3 },
] as const

export const pendingCase = imageCase.map((row, index) => ({ ...row, status: index === 0 ? 'pending' : 'correct' }))
export const tiedNegativeTotals = [{ groupId: 'A', total: -2 }, { groupId: 'B', total: -2 }, { groupId: 'C', total: 0 }]
export const mixedQuestions = [
  { questionNo: '1（1）', kind: 'single-choice', content: '選正確答案', options: [{ id: 'choice-a', text: '甲' }, { id: 'choice-b', text: '乙' }], correctOptionId: 'choice-a' },
  { questionNo: '1（2）', kind: 'short', content: '請說明原因' },
] as const
export const fakeIdentities = [{ provider: 'google', sub: 'fixture-sub-one' }, { provider: 'google', sub: 'fixture-sub-two' }] as const

/** Explicitly controllable, never creates a network connection or reads real credentials. */
export class DelayedFakeSheet {
  readonly cells = new Map<string, string | number | boolean | null>([['A1', '原標題'], ['B2', null], ['B3', 7]])
  readonly writes: string[][] = []
  private gate: Promise<void> = Promise.resolve()
  private releaseGate?: () => void
  pause() { this.gate = new Promise(resolve => { this.releaseGate = resolve }) }
  resume() { this.releaseGate?.(); this.releaseGate = undefined }
  async read(cells: string[]) { await this.gate; return cells.map(cell => this.cells.get(cell) ?? null) }
  async write(values: { cell: string; value: string | number | boolean | null }[]) {
    await this.gate
    this.writes.push(values.map(value => value.cell))
    for (const { cell, value } of values) this.cells.set(cell, value)
  }
}

export function seedClassroom(db: Database.Database) {
  for (const id of ['owner', 'other-owner']) {
    db.prepare('INSERT INTO teacher VALUES (?,?,?,?,?,?,?,?)').run(id, id, id, id, 'local', 'fixture-not-a-credential', 'active', 1)
  }
  db.prepare("INSERT INTO activity(id,activity_code,name,owner_teacher_id,mode,bonus_profile) VALUES ('fixture','123456','隔離測試','owner','scoring-priority','extended')").run()
  for (const { groupId } of imageCase) {
    db.prepare('INSERT INTO activity_group VALUES (?,?,?,?)').run('fixture', groupId, groupId, groupId)
    for (const device of [1, 2]) {
      const tokenHash = createHash('sha256').update(`fixture-${groupId}-${device}`).digest('hex')
      db.prepare("INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,'fixture',?)").run(tokenHash, 4_000_000_000_000, groupId)
    }
  }
  db.prepare("INSERT INTO question VALUES ('fixture','1（1）','1','1',0,1,1,NULL),('fixture','1（2）','1','2',0,2,1,'7')").run()
  return db
}

export function enhancementFixture() {
  const db = legacyDatabase()
  try { seedClassroom(db) } catch (error) { db.close(); throw error }
  return { db, sheet: new DelayedFakeSheet(), identities: fakeIdentities, questions: mixedQuestions, close: () => db.close() }
}
