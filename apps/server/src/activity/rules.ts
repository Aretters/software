import type Database from 'better-sqlite3'

export const classroomVersion = 'classroom-v1' as const
export type JudgmentStatus = 'pending' | 'correct' | 'incorrect'
export type ClassroomRules = {
  activity_id: string
  rules_version: typeof classroomVersion
  opening_mode: 'sequential' | 'all'
  priority_policy: 'lowest-current' | 'previous-final' | 'none'
  previous_activity_id: string | null
  public_scores_enabled: 0 | 1
  live_sheet_enabled: 0 | 1
  rules_revision: number
  public_version: number
  frozen_at: number | null
  rules_edition: 1 | 2
  priority_enabled: 0 | 1
  sync_after_close: 0 | 1
  previous_auto_match: 0 | 1
}
export type ClassroomVersions = {
  activityRevision: number
  questionRevision: number
  judgmentRevision: number
  scoreRevision: number
  resultRevision: number
  submissionRevision: number
  publicVersion: number
  desiredRevision: number
}
/** The explicit row, never the old extended profile, selects the new policy. */
export function classroomRules(db: Database.Database, activityId: string) {
  return db.prepare('SELECT * FROM activity_rules WHERE activity_id=?').get(activityId) as ClassroomRules | undefined
}

/** Rule edition 2 (007 OpenSpec parity) is opted in per activity at creation. */
export function edition2(rules: ClassroomRules | undefined) { return rules?.rules_edition === 2 }

export function domainError(code: string): never { throw new Error('DOMAIN:' + code) }

export function teacherProof(db: Database.Database, activityId: string, actor: unknown) {
  if (!actor || typeof actor !== 'object') return domainError('LOGIN_REQUIRED')
  const { token_hash, teacher_id } = actor as { token_hash?: unknown; teacher_id?: unknown }
  if (typeof token_hash !== 'string' || typeof teacher_id !== 'string') return domainError('LOGIN_REQUIRED')
  const valid = db.prepare("SELECT 1 FROM session s JOIN teacher t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.teacher_id=? AND s.role='teacher' AND s.expires_at>? AND t.state='active'").get(token_hash, teacher_id, Date.now())
  if (!valid) return domainError('LOGIN_REQUIRED')
  if (!db.prepare('SELECT 1 FROM activity WHERE id=? AND owner_teacher_id=?').get(activityId, teacher_id)) return domainError('NOT_FOUND')
  return { tokenHash: token_hash, teacherId: teacher_id }
}

export function studentProof(db: Database.Database, activityId: string, groupId: string, tokenHash: unknown) {
  if (typeof tokenHash !== 'string') return domainError('LOGIN_REQUIRED')
  const valid = db.prepare(`SELECT 1 FROM session s JOIN student_session_guard g ON g.token_hash=s.token_hash
    JOIN group_credential c ON c.activity_id=s.activity_id AND c.group_id=s.group_id
    WHERE s.token_hash=? AND s.role='student' AND s.activity_id=? AND s.group_id=? AND s.expires_at>?
    AND g.credential_revision=c.credential_revision`).get(tokenHash, activityId, groupId, Date.now())
  if (!valid) return domainError('LOGIN_REQUIRED')
}
