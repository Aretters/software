import {exportState} from '../sheets/export-state.ts'
import {refreshDisplay} from '../sheets/display-outbox.ts'
import { randomInt, randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { record, textName, uuid } from '../auth/validation.ts'
import { classroomRules, domainError, teacherProof } from './rules.ts'
import { canonicalDigest, replayReceipt } from '../http/teaching-routes.ts'
import { reconcileScores } from './score-components.ts'
import { publishedScores } from './teaching-snapshot.ts'
import { questionCommand } from '../teaching/questions.ts'
import { changePolicy } from './policy.ts'
import { lifecycleCommand } from './teaching-lifecycle.ts'
import { classroomSubmit } from './teaching-submit.ts'
import { chatPost } from './chat.ts'
import { commitGroupJoin,commitPasswordReset } from '../teaching/group-credentials.ts'
import {gradingBatch} from '../teaching/grading-batches.ts'
import {displayCommand,displayRecoveryData,displayRecoveryFinish} from '../sheets/display-plan.ts'

export function createClassroomActivity(db: Database.Database, input: Record<string, unknown>) {
  return db.transaction(() => {
    const actor = input.actor as { teacher_id?: string; token_hash?: string } | undefined
    if (!actor?.teacher_id || !actor.token_hash || !db.prepare("SELECT 1 FROM session s JOIN teacher t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.teacher_id=? AND s.role='teacher' AND s.expires_at>? AND t.state='active'").get(actor.token_hash, actor.teacher_id, Date.now())) return domainError('LOGIN_REQUIRED')
    const body = record(input.body, ['name', 'requestId', 'profile', 'durationSeconds', 'rulesVersion', 'rulesEdition'])
    const name = textName(body?.name, 80), duration = body?.durationSeconds ?? null
    if (!body || !name || !uuid(body.requestId) || body.rulesVersion !== 'classroom-v1' || (body.profile !== undefined && body.profile !== 'extended') || (body.rulesEdition !== undefined && body.rulesEdition !== 1 && body.rulesEdition !== 2) || (duration !== null && (typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration < 1 || duration > 3600))) return domainError('INVALID_INPUT')
    const edition = body.rulesEdition === 2 ? 2 : 1
    const digest = canonicalDigest({ actor: actor.teacher_id, operation: 'classroom-create', name, profile: 'extended', duration, rulesVersion: 'classroom-v1', ...(edition === 2 ? { rulesEdition: 2 } : {}) })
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
    db.prepare('INSERT INTO activity_rules(activity_id,rules_edition) VALUES (?,?)').run(id, edition)
    db.prepare('INSERT INTO create_operation VALUES (?,?,?,?,?)').run(actor.teacher_id, body.requestId, name, id, Date.now())
    const response = { activityId: id, activityCode: code, name, phase: 'prepare', mode: 'scoring-priority', profile: 'extended', rulesVersion: 'classroom-v1', rulesEdition: edition }
    db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id, body.requestId, 'classroom-create', digest, JSON.stringify(response))
    return { ...response, replayed: false }
  }).immediate()
}

/** Every opt-in command must be handled here, never by legacy scoring fall-through. */
export function teachingOperation(db: Database.Database, kind: string, input: Record<string, unknown>): unknown {
  return db.transaction(()=>{const result=teachingCommand(db,kind,input);refreshDisplay(db,String(input.id),Number(input.time??Date.now()));return result}).immediate()
}
function teachingCommand(db: Database.Database, kind: string, input: Record<string, unknown>): unknown {
  return db.transaction(() => {
    const id = String(input.id), rules = classroomRules(db,id)
    if (!rules) return domainError('NOT_FOUND')
    if(kind==='classroom-join')return commitGroupJoin(db,id,input)
    if(kind==='batch-submit')return classroomSubmit(db,id,input)
    if(kind==='chat-post')return chatPost(db,id,input)
    if(kind==='submit')return domainError('BATCH_REQUIRED')
    if(kind==='expire'||kind==='expire-unit')return lifecycleCommand(db,id,kind,input)
    // 008: course teaching assistants may judge and batch-grade; every other command stays owner-only.
    const actor = teacherProof(db,id,input.actor,['judge','grading-batch','grading-undo'].includes(kind))
    if(kind.startsWith('export-'))return exportState(db,kind,{...input,teacherId:actor.teacherId})
    if(kind==='display-recovery-data')return displayRecoveryData(db,id,String(input.operationId))
    if(kind==='display-recovery-finish'){
      if(input.result!=='success'&&input.result!=='failed'||!input.verified||typeof input.verified!=='object')return domainError('INVALID_INPUT')
      return displayRecoveryFinish(db,id,String(input.operationId),input.result,input.verified as Record<string,unknown>,Number(input.time??Date.now()))
    }
    if(kind==='grading-batch'||kind==='grading-undo')return gradingBatch(db,id,actor.teacherId,kind,input)
    if(kind==='group-reset'){
      if(!uuid(input.requestId)||typeof input.digest!=='string'||!/^[a-f0-9]{64}$/.test(input.digest))return domainError('INVALID_INPUT')
      const scope=`classroom:${actor.teacherId}:group-reset`,previous=replayReceipt(db,id,input.requestId,scope,input.digest)
      if(previous!==undefined)return previous
      const response=commitPasswordReset(db,id,actor.teacherId,input)
      db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,input.requestId,scope,input.digest,JSON.stringify(response))
      return response
    }
    if(kind==='start'||kind==='end')return lifecycleCommand(db,id,kind,input)
    if(kind==='display-pause'||kind==='display-release'){
      if(!uuid(input.requestId)||typeof input.expectedRevision!=='number'||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)return domainError('INVALID_INPUT')
      const scope=`classroom:${actor.teacherId}:${kind}`,digest=canonicalDigest({scope,id,expectedRevision:input.expectedRevision})
      const previous=replayReceipt(db,id,input.requestId,scope,digest)
      if(previous!==undefined)return previous
      const response=displayCommand(db,id,kind,input)
      db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,input.requestId,scope,digest,JSON.stringify(response))
      return response
    }
    if(['unit-open','unit-close','timer'].includes(kind)){
      if(!uuid(input.requestId)||typeof input.expectedRevision!=='number'||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)return domainError('INVALID_INPUT')
      const scope=`classroom:${actor.teacherId}:${kind}`,{actor:unusedActor,time:unusedTime,...intent}=input,digest=canonicalDigest({scope,...intent})
      const previous=replayReceipt(db,id,input.requestId,scope,digest)
      if(previous!==undefined)return previous
      const response=lifecycleCommand(db,id,kind,input)
      db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,input.requestId,scope,digest,JSON.stringify(response))
      return response
    }
    if (kind.startsWith('question-')||kind==='rules-update') {
      if(!uuid(input.requestId)||typeof input.expectedRevision!=='number'||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)return domainError('INVALID_INPUT')
      const scope=`classroom:${actor.teacherId}:${kind}`,{actor:unusedActor,time:unusedTime,displayAuthorized:unusedAuthorization,...intent}=input
      const digest=canonicalDigest({scope,...intent}),previous=replayReceipt(db,id,input.requestId,scope,digest)
      if(previous!==undefined)return {...previous as Record<string,unknown>,replayed:true}
      const response=kind==='rules-update'?changePolicy(db,id,actor.teacherId,input):questionCommand(db,id,kind,input)
      db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,input.requestId,scope,digest,JSON.stringify(response))
      return {...response,replayed:false}
    }
    if (kind !== 'judge') return domainError('CLASSROOM_NOT_READY')
    if (!uuid(input.requestId) || typeof input.group!=='string' || typeof input.questionNo!=='string' || !['pending','correct','incorrect'].includes(String(input.status)) || typeof input.expectedRevision!=='number' || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision<0) return domainError('INVALID_INPUT')
    const scope = `classroom:${actor.teacherId}:judge`
    const digest = canonicalDigest({ scope,id,group:input.group,questionNo:input.questionNo,status:input.status,expectedRevision:input.expectedRevision })
    const previous = replayReceipt(db,id,input.requestId,scope,digest)
    if (previous!==undefined) return previous
    const activity = db.prepare('SELECT phase,result_revision,export_lock FROM activity WHERE id=?').get(id) as { phase:string;result_revision:number;export_lock:string|null }
    if (!['answer','results'].includes(activity.phase)) return domainError('WRONG_PHASE')
    if (activity.export_lock) {
      const exporting = db.prepare('SELECT purpose,status FROM verified_export WHERE operation_id=?').get(activity.export_lock) as {purpose:string;status:string}|undefined
      if (!exporting || exporting.purpose==='formal') return domainError('EXPORT_IN_PROGRESS')
    }
    const round = db.prepare('SELECT status FROM question_round WHERE activity_id=? AND question_no=?').get(id,input.questionNo) as {status:string}|undefined
    if (!round || round.status!=='closed') return domainError('ROUND_CLOSED')
    const old = db.prepare('SELECT status,revision FROM judgment WHERE activity_id=? AND group_id=? AND question_no=?').get(id,input.group,input.questionNo) as {status:string;revision:number}|undefined
    if (!old) return domainError('NOT_FOUND')
    if (old.revision!==input.expectedRevision) return domainError('VERSION_CONFLICT')
    const before = JSON.stringify(publishedScores(db,id))
    const changed = old.status!==input.status
    const resultRevision = activity.result_revision+Number(changed)
    if (changed) {
      db.prepare('UPDATE judgment SET status=?,revision=revision+1 WHERE activity_id=? AND group_id=? AND question_no=?').run(String(input.status),id,input.group,input.questionNo)
      db.prepare('INSERT INTO judgment_audit VALUES (?,?,?,?,?,?,?,?,?)').run(randomUUID(),id,input.group,input.questionNo,String(input.status),old.revision+1,actor.teacherId,actor.assistant?'ta':'owner',Number(input.time??Date.now()))
      reconcileScores(db,id,input.questionNo,resultRevision,input.requestId,'judgment',Number(input.time??Date.now()))
      db.prepare('UPDATE activity SET result_revision=? WHERE id=?').run(resultRevision,id)
      if (before!==JSON.stringify(publishedScores(db,id))) db.prepare('UPDATE activity_rules SET public_version=public_version+1 WHERE activity_id=?').run(id)
    }
    const response = { status:input.status,revision:old.revision+Number(changed),resultRevision }
    db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,input.requestId,scope,digest,JSON.stringify(response))
    return response
  }).immediate()
}
