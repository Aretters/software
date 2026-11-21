import type Database from 'better-sqlite3'
import { classroomRules, domainError } from './rules.ts'

export type PublishedScore = { groupName: string; wagerScore: number; speedScore: number; totalScore: number; rank: number }

/** Explicit allowlist; never spread a teacher snapshot into a student response. */
export function publishedScores(db: Database.Database, activityId: string): { publicVersion: number; provisional: boolean; rows: PublishedScore[] } {
  const rules = classroomRules(db, activityId)
  if (!rules) return domainError('NOT_FOUND')
  const rows = db.prepare(`SELECT g.id AS groupId,g.display_name AS groupName,
    COALESCE(SUM(CASE WHEN p.unit_id IS NOT NULL THEN s.wager_score ELSE 0 END),0) AS wagerScore,
    COALESCE(SUM(CASE WHEN p.unit_id IS NOT NULL THEN s.speed_score ELSE 0 END),0) AS speedScore,
    MAX(CASE WHEN p.unit_id IS NOT NULL AND s.provisional_reason IS NOT NULL THEN 1 ELSE 0 END) AS provisional
    FROM activity_group g LEFT JOIN score_component_state s ON s.activity_id=g.activity_id AND s.group_id=g.id
    LEFT JOIN unit_membership m ON m.activity_id=s.activity_id AND m.question_no=s.question_no
    LEFT JOIN published_unit_state p ON p.activity_id=m.activity_id AND p.unit_id=m.unit_id
    WHERE g.activity_id=? GROUP BY g.id ORDER BY (wagerScore+speedScore) DESC,g.display_name,g.id`).all(activityId) as { groupId: string; groupName: string; wagerScore: number; speedScore: number; provisional: number }[]
  let previous: number | undefined, rank = 0
  const publicRows = rows.map((row, index) => {
    const totalScore = row.wagerScore + row.speedScore
    if (previous !== totalScore) rank = index + 1
    previous = totalScore
    return { groupName: row.groupName, wagerScore: row.wagerScore, speedScore: row.speedScore, totalScore, rank }
  })
  return { publicVersion: rules.public_version, provisional: rows.some(row => row.provisional === 1), rows: publicRows }
}

export type DisplayStatus = {
  desiredGeneration: number
  processedGeneration: number
  state: 'waiting' | 'running' | 'blocked' | 'idle'
  items: { questionNo: string; desiredRevision: number; lastVerifiedRevision: number | null; syncState: string }[]
}
