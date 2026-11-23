import { expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import { imageCase } from '../fixtures/enhancements/scenarios'
import { closedClassroom } from '../fixtures/enhancements/closed'
import { calculateScores } from '../../apps/server/src/activity/score-components'
import { teachingOperation } from '../../apps/server/src/activity/teaching-engine'

test('wager and speed follow all fifteen image values; zero wager earns four and totals may be negative', () => {
  const scores = calculateScores(imageCase.map((row, i) => ({ ...row, receiptSeq: i + 1 })))
  expect(scores.map(row => [row.wagerScore, row.speedScore, row.totalScore])).toEqual([[-3,0,-3],[0,4,4],[2,2,4],[1,1,2],[3,0,3]])
})

test('earlier pending blocks uncertain speed, later pending cannot undo confirmed awards or fourth-place zero', () => {
  const rows = imageCase.map((row, i) => ({ ...row, receiptSeq: i + 1, status: 'correct' }))
  expect(calculateScores([{ ...rows[0], status: 'pending' }, ...rows.slice(1)])[1]).toMatchObject({ wagerScore: 0, speedScore: 0, provisionalReason: 'earlier-pending' })
  const result = calculateScores([...rows.slice(0, 3), { ...rows[3], status: 'pending' }, rows[4]])
  expect(result.map(row => row.speedScore)).toEqual([4,2,1,0,0])
  expect(result[4].provisionalReason).toBeNull()
  expect(calculateScores(rows.map(row => ({ ...row, status: 'incorrect' }))).every(row => row.speedScore === 0)).toBe(true)
  for (const wager of [-1, 4, '3', null, 0.5]) expect(() => calculateScores([{ ...rows[0], wager }])).toThrow('INVALID_WAGER')
})

test('judgments redistribute other groups through independent score versions, no old ledger and no duplicate retry', () => {
  const f = closedClassroom()
  try {
    for (const row of imageCase) teachingOperation(f.db, 'judge', { id:'fixture',group:row.groupId,questionNo:'1（1）',status:row.status,expectedRevision:0,requestId:randomUUID(),actor:f.actor })
    expect(f.db.prepare('SELECT wager_score,speed_score FROM score_component_state ORDER BY group_id').all()).toEqual(imageCase.map(row => ({ wager_score: row.wagerScore, speed_score: row.speedScore })))
    const request = { id:'fixture',group:'A',questionNo:'1（1）',status:'correct',expectedRevision:1,requestId:randomUUID(),actor:f.actor }
    const first = teachingOperation(f.db, 'judge', request)
    const count = f.db.prepare('SELECT COUNT(*) AS n FROM score_component_entry').get()
    expect(teachingOperation(f.db, 'judge', request)).toEqual(first)
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM score_component_entry').get()).toEqual(count)
    expect(f.db.prepare("SELECT revision FROM judgment WHERE group_id='B'").get()).toEqual({ revision:1 })
    expect(f.db.prepare('SELECT speed_score FROM score_component_state ORDER BY group_id').all()).toEqual([4,2,1,0,0].map(speed_score => ({ speed_score })))
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM score_entry').get()).toEqual({ n:0 })
    expect(f.db.prepare('SELECT receipt_seq FROM submission ORDER BY receipt_seq').all()).toEqual([1,2,3,4,5].map(receipt_seq => ({ receipt_seq })))
    expect(() => teachingOperation(f.db, 'judge', { ...request, status:'incorrect' })).toThrow('REQUEST_CONFLICT')
  } finally { f.close() }
})

test('open-unit, stale, wrong-owner and revoked replay are rejected without changing any score', () => {
  const f = closedClassroom()
  try {
    const request = { id:'fixture',group:'A',questionNo:'1（1）',status:'correct',expectedRevision:0,requestId:randomUUID(),actor:f.actor }
    expect(() => teachingOperation(f.db, 'judge', { ...request, expectedRevision:9 })).toThrow('VERSION_CONFLICT')
    expect(() => teachingOperation(f.db, 'judge', { ...request, actor:{...f.actor,teacher_id:'other-owner'} })).toThrow('LOGIN_REQUIRED')
    const success = teachingOperation(f.db, 'judge', request)
    expect(success).toBeTruthy()
    f.db.prepare('DELETE FROM session WHERE token_hash=?').run(f.actor.token_hash)
    expect(() => teachingOperation(f.db, 'judge', request)).toThrow('LOGIN_REQUIRED')
    expect(f.db.prepare("SELECT result_revision FROM activity WHERE id='fixture'").get()).toEqual({ result_revision:1 })
  } finally { f.close() }
})
