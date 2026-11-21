import { randomInt, randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { record, textName, uuid } from '../auth/validation.ts'
import { classroomRules, domainError } from './rules.ts'
import { canonicalDigest } from '../http/teaching-routes.ts'

export function createClassroomActivity(db: Database.Database, input: Record<string, unknown>) {
  return db.transaction(() => {
    const actor = input.actor as { teacher_id?: string; token_hash?: string } | undefined
    if (!actor?.teacher_id || !actor.token_hash || !db.prepare("SELECT 1 FROM session s JOIN teacher t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.teacher_id=? AND s.role='teacher' AND s.expires_at>? AND t.state='active'").get(actor.token_hash, actor.teacher_id, Date.now())) return domainError('LOGIN_REQUIRED')
    const body = record(input.body, ['name', 'requestId', 'profile', 'durationSeconds', 'rulesVersion'])
    const name = textName(body?.name, 80), duration = body?.durationSeconds ?? null
    if (!body || !name || !uuid(body.requestId) || body.rulesVersion !== 'classroom-v1' || (body.profile !== undefined && body.profile !== 'extended') || (duration !== null && (typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration < 1 || duration > 3600))) return domainError('INVALID_INPUT')
    const digest = canonicalDigest({ actor: actor.teacher_id, operation: 'classroom-create', name, profile: 'extended', duration, rulesVersion: 'classroom-v1' })
    const prior = db.prepare('SELECT a.id AS activityId,a.activity_code AS activityCode,r.digest,r.kind,r.response FROM create_operation c JOIN activity a ON a.id=c.activity_id LEFT JOIN operation_receipt r ON r.activity_id=a.id AND r.request_id=c.request_id WHERE c.teacher_id=? AND c.request_id=?').get(actor.teacher_id, body.requestId) as { activityId: string; activityCode: string; digest: string; kind: string; response: string } | undefined
    if (prior) {
      if (prior.kind !== 'classroom-create' || prior.digest !== digest) return domainError('REQUEST_CONFLICT')
      return { ...JSON.parse(prior.response), replayed: true }
    }
    let code: string | undefined
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = String(randomInt(1_000_000)).padStart(6, '0')
      if (!db.prepare("SELECT 1 FROM activity WHERE activity_code=? AND phase IN ('prepare','answer')").get(candidate)) { code = candidate; break }
    }
    if (!code) return domainError('CODE_UNAVAILABLE')
    const id = randomUUID()
    db.prepare("INSERT INTO activity(id,activity_code,name,owner_teacher_id,mode,bonus_profile,duration_seconds) VALUES (?,?,?,?,'scoring-priority','extended',?)").run(id, code, name, actor.teacher_id, duration)
    db.prepare('INSERT INTO activity_rules(activity_id) VALUES (?)').run(id)
    db.prepare('INSERT INTO create_operation VALUES (?,?,?,?,?)').run(actor.teacher_id, body.requestId, name, id, Date.now())
    const response = { activityId: id, activityCode: code, name, phase: 'prepare', mode: 'scoring-priority', profile: 'extended', rulesVersion: 'classroom-v1' }
    db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id, body.requestId, 'classroom-create', digest, JSON.stringify(response))
    return { ...response, replayed: false }
  }).immediate()
}

/** Every opt-in command must be handled here, never by legacy scoring fall-through. */
export function teachingOperation(db: Database.Database, kind: string, input: Record<string, unknown>): unknown {
  if (!classroomRules(db, String(input.id))) return domainError('NOT_FOUND')
  // Until each story is implemented this explicit refusal prevents enabling partial rules.
  return domainError('CLASSROOM_NOT_READY')
}
