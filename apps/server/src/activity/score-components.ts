import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { domainError } from './rules.ts'

type ScoreInput = { groupId: string; receiptSeq: number; wager: unknown; status: string }
export type ComponentScore = { groupId: string; wagerScore: number; speedScore: number; totalScore: number; speedRank: number | null; provisionalReason: string | null }

export function calculateScores(input: ScoreInput[]): ComponentScore[] {
  let correct = 0, pending = 0
  return [...input].sort((a,b) => a.receiptSeq-b.receiptSeq).map(row => {
    if (typeof row.wager !== 'number' || !Number.isInteger(row.wager) || row.wager < 0 || row.wager > 3) return domainError('INVALID_WAGER')
    if (!['pending','correct','incorrect'].includes(row.status)) return domainError('INVALID_JUDGMENT')
    const wagerScore = row.wager===0?0:row.status === 'correct' ? row.wager : row.status === 'incorrect' ? -row.wager : 0
    let speedScore = 0, speedRank: number | null = null, provisionalReason: string | null = null
    if (row.status === 'correct') {
      correct++
      if (pending === 0) { speedRank = correct; speedScore = [4,2,1][correct-1] ?? 0 }
      else if (correct <= 3) provisionalReason = 'earlier-pending'
    } else if (row.status === 'pending') { pending++; provisionalReason = 'unjudged' }
    return { groupId:row.groupId,wagerScore,speedScore,totalScore:wagerScore+speedScore,speedRank,provisionalReason }
  })
}

/** Runs inside the caller's single writer transaction; never starts external I/O. */
export function reconcileScores(db: Database.Database, id: string, questionNo: string, resultRevision: number, operationId: string, cause: 'judgment'|'batch'|'undo'|'auto-publish', time: number) {
  const input = db.prepare(`SELECT s.group_id AS groupId,s.receipt_seq AS receiptSeq,s.wager,j.status FROM submission s
    JOIN judgment j USING(activity_id,group_id,question_no) WHERE s.activity_id=? AND s.question_no=? ORDER BY s.receipt_seq`).all(id,questionNo) as ScoreInput[]
  for (const row of calculateScores(input)) {
    db.prepare('INSERT INTO score_component_state(activity_id,group_id,question_no) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(id,row.groupId,questionNo)
    const old = db.prepare('SELECT * FROM score_component_state WHERE activity_id=? AND group_id=? AND question_no=?').get(id,row.groupId,questionNo) as { wager_score:number;speed_score:number;score_revision:number;speed_rank:number|null;provisional_reason:string|null }
    if (old.wager_score===row.wagerScore && old.speed_score===row.speedScore && old.speed_rank===row.speedRank && old.provisional_reason===row.provisionalReason) continue
    const revision = old.score_revision+1
    for (const [component,delta] of [['wager',row.wagerScore-old.wager_score],['speed',row.speedScore-old.speed_score]] as const) {
      if (delta) db.prepare('INSERT INTO score_component_entry VALUES (?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),id,row.groupId,questionNo,component,revision,delta,operationId,cause,time)
    }
    db.prepare('UPDATE score_component_state SET wager_score=?,speed_score=?,speed_rank=?,provisional_reason=?,score_revision=?,result_revision=? WHERE activity_id=? AND group_id=? AND question_no=?').run(row.wagerScore,row.speedScore,row.speedRank,row.provisionalReason,revision,resultRevision,id,row.groupId,questionNo)
  }
}
