import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { classroomRules, domainError, edition2 } from './rules.ts'

type ScoreInput = { groupId: string; receiptSeq: number; wager: unknown; status: string }
export type ComponentScore = { groupId: string; wagerScore: number; speedScore: number; totalScore: number; speedRank: number | null; provisionalReason: string | null }

/** rankCurrentCorrect (edition 2, OpenSpec parity): 4／2／1 go to the groups judged fully correct so far, marked provisional
 *  while an earlier submission is still pending, and are re-ranked by later judgments. Edition 1 withholds them instead. */
export function calculateScores(input: ScoreInput[], rankCurrentCorrect = false): ComponentScore[] {
  let correct = 0, pending = 0
  return [...input].sort((a,b) => a.receiptSeq-b.receiptSeq).map(row => {
    if (typeof row.wager !== 'number' || !Number.isInteger(row.wager) || row.wager < 0 || row.wager > 3) return domainError('INVALID_WAGER')
    if (!['pending','correct','incorrect'].includes(row.status)) return domainError('INVALID_JUDGMENT')
    const wagerScore = row.wager===0?0:row.status === 'correct' ? row.wager : row.status === 'incorrect' ? -row.wager : 0
    let speedScore = 0, speedRank: number | null = null, provisionalReason: string | null = null
    if (row.status === 'correct') {
      correct++
      if (pending === 0 || rankCurrentCorrect) { speedRank = correct; speedScore = [4,2,1][correct-1] ?? 0; if (pending > 0 && correct <= 3) provisionalReason = 'earlier-pending' }
      else if (correct <= 3) provisionalReason = 'earlier-pending'
    } else if (row.status === 'pending') { pending++; provisionalReason = 'unjudged' }
    return { groupId:row.groupId,wagerScore,speedScore,totalScore:wagerScore+speedScore,speedRank,provisionalReason }
  })
}

type StoredScore = { wagerScore:number; speedScore:number; speedRank:number|null; provisionalReason:string|null }

function applyScore(db: Database.Database, id: string, groupId: string, questionNo: string, row: StoredScore, resultRevision: number, operationId: string, cause: string, time: number) {
  db.prepare('INSERT INTO score_component_state(activity_id,group_id,question_no) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(id,groupId,questionNo)
  const old = db.prepare('SELECT * FROM score_component_state WHERE activity_id=? AND group_id=? AND question_no=?').get(id,groupId,questionNo) as { wager_score:number;speed_score:number;score_revision:number;speed_rank:number|null;provisional_reason:string|null }
  if (old.wager_score===row.wagerScore && old.speed_score===row.speedScore && old.speed_rank===row.speedRank && old.provisional_reason===row.provisionalReason) return
  const revision = old.score_revision+1
  for (const [component,delta] of [['wager',row.wagerScore-old.wager_score],['speed',row.speedScore-old.speed_score]] as const) {
    if (delta) db.prepare('INSERT INTO score_component_entry VALUES (?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),id,groupId,questionNo,component,revision,delta,operationId,cause,time)
  }
  db.prepare('UPDATE score_component_state SET wager_score=?,speed_score=?,speed_rank=?,provisional_reason=?,score_revision=?,result_revision=? WHERE activity_id=? AND group_id=? AND question_no=?').run(row.wagerScore,row.speedScore,row.speedRank,row.provisionalReason,revision,resultRevision,id,groupId,questionNo)
}

/** Edition 2: a group's unit is correct only when every member is correct; any incorrect member makes the unit incorrect. */
export function unitStatus(statuses: string[]) {
  return statuses.some(s => s === 'incorrect') ? 'incorrect' : statuses.length && statuses.every(s => s === 'correct') ? 'correct' : 'pending'
}

/** Edition 2 (007): one wager and one 4／2／1 speed rank per unit, stored on the unit's first member (head); other members carry zero. */
function reconcileUnit(db: Database.Database, id: string, questionNo: string, resultRevision: number, operationId: string, cause: 'judgment'|'batch'|'undo'|'auto-publish', time: number) {
  const unit = db.prepare('SELECT unit_id FROM unit_membership WHERE activity_id=? AND question_no=?').get(id,questionNo) as { unit_id:string }|undefined
  if (!unit) return
  const members = (db.prepare('SELECT question_no FROM unit_membership WHERE activity_id=? AND unit_id=? ORDER BY ordinal').all(id,unit.unit_id) as { question_no:string }[]).map(m => m.question_no)
  const rows = db.prepare(`SELECT s.group_id AS groupId,s.question_no AS questionNo,s.receipt_seq AS receiptSeq,s.wager,j.status FROM submission s
    JOIN judgment j USING(activity_id,group_id,question_no) JOIN unit_membership m ON m.activity_id=s.activity_id AND m.question_no=s.question_no
    WHERE s.activity_id=? AND m.unit_id=? ORDER BY s.receipt_seq`).all(id,unit.unit_id) as (ScoreInput & { questionNo:string })[]
  const groups = new Map<string, { groupId:string; receiptSeq:number; wager:unknown; statuses:string[] }>()
  for (const row of rows) {
    const group = groups.get(row.groupId) ?? { groupId:row.groupId, receiptSeq:row.receiptSeq, wager:row.wager, statuses:[] }
    group.receiptSeq = Math.min(group.receiptSeq,row.receiptSeq)
    if (row.questionNo === members[0]) group.wager = row.wager
    group.statuses.push(row.status)
    groups.set(row.groupId,group)
  }
  const scored = calculateScores([...groups.values()].map(g => ({ groupId:g.groupId, receiptSeq:g.receiptSeq, wager:g.wager, status:g.statuses.length===members.length?unitStatus(g.statuses):'pending' })), true)
  for (const score of scored) for (const member of members) {
    if (!db.prepare('SELECT 1 FROM submission WHERE activity_id=? AND group_id=? AND question_no=?').get(id,score.groupId,member)) continue
    const head = member === members[0]
    applyScore(db,id,score.groupId,member,{ wagerScore:head?score.wagerScore:0, speedScore:head?score.speedScore:0, speedRank:head?score.speedRank:null, provisionalReason:score.provisionalReason },resultRevision,operationId,cause,time)
  }
}

/** Runs inside the caller's single writer transaction; never starts external I/O. */
export function reconcileScores(db: Database.Database, id: string, questionNo: string, resultRevision: number, operationId: string, cause: 'judgment'|'batch'|'undo'|'auto-publish', time: number) {
  if (edition2(classroomRules(db,id))) return reconcileUnit(db,id,questionNo,resultRevision,operationId,cause,time)
  const input = db.prepare(`SELECT s.group_id AS groupId,s.receipt_seq AS receiptSeq,s.wager,j.status FROM submission s
    JOIN judgment j USING(activity_id,group_id,question_no) WHERE s.activity_id=? AND s.question_no=? ORDER BY s.receipt_seq`).all(id,questionNo) as ScoreInput[]
  for (const row of calculateScores(input)) applyScore(db,id,row.groupId,questionNo,row,resultRevision,operationId,cause,time)
}
