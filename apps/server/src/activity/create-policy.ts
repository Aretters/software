import { randomInt, randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import { record, textName, uuid } from '../auth/validation.ts'
import { canonicalDigest } from '../http/teaching-routes.ts'
import { domainError } from './rules.ts'

type Actor = {teacher_id?:string|null;token_hash?:string}
type Receipt = {kind:string;digest:string;response:string}
const fields=['name','requestId','profile','durationSeconds','rulesVersion','rulesEdition']

function originalResponse(receipt:Receipt,activityId:string):Record<string,unknown> {
 try{
  const value=JSON.parse(receipt.response)
  if(value&&typeof value==='object'&&!Array.isArray(value)&&value.activityId===activityId)return value
 }catch{ /* Invalid persistent intent must never trigger a fresh creation. */ }
 return domainError('CREATE_INTENT_UNVERIFIABLE')
}

/** The caller supplies only server-verified course context, never a body scope. */
export function createWithPolicy(db:Database.Database,input:Record<string,unknown>,courseId:string|null=null) {
 return db.transaction(()=>{
  const actor=input.actor as Actor|undefined
  if(!actor?.teacher_id||!actor.token_hash||!db.prepare("SELECT 1 FROM session s JOIN teacher t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.teacher_id=? AND s.role='teacher' AND s.expires_at>? AND t.state='active'").get(actor.token_hash,actor.teacher_id,Date.now()))return domainError('LOGIN_REQUIRED')
  const identity=db.prepare('SELECT ti.identity_id,t.username_normalized FROM teacher_identity ti JOIN teacher t ON t.id=ti.teacher_id WHERE ti.teacher_id=?').get(actor.teacher_id) as {identity_id:string;username_normalized:string}|undefined
  if(identity&&(courseId||identity.username_normalized.startsWith('google_'))&&!db.prepare('SELECT 1 FROM teacher_grant WHERE identity_id=?').get(identity.identity_id))return domainError('TEACHER_GRANT_REQUIRED')
  if(courseId&&(!identity||!db.prepare('SELECT 1 FROM course WHERE id=? AND owner_identity_id=? AND owner_teacher_id=?').get(courseId,identity.identity_id,actor.teacher_id)))return domainError('NOT_FOUND')
  const b=record(input.body,courseId?['name','requestId']:fields), name=textName(b?.name,80)
  if(!b||!name||!uuid(b.requestId))return domainError('INVALID_ACTIVITY')
  if(b.profile!==undefined&&!['base','extended'].includes(String(b.profile)))return domainError('INVALID_ACTIVITY')
  if(b.rulesVersion!==undefined&&b.rulesVersion!=='classroom-v1'||b.rulesEdition!==undefined&&b.rulesEdition!==1&&b.rulesEdition!==2)return domainError('INVALID_RULES')
  const duration=b.durationSeconds??null
  if(duration!==null&&(typeof duration!=='number'||!Number.isSafeInteger(duration)||duration<1||duration>3600))return domainError('INVALID_TIMER')
  const scope=courseId?{courseId}:'standalone'
  const digest=canonicalDigest({operation:'activity-create-v2',actor:actor.teacher_id,scope,name,profile:'extended',durationSeconds:duration,rulesVersion:'classroom-v1',rulesEdition:2})
  const prior=db.prepare('SELECT c.name,c.activity_id,a.course_id FROM create_operation c JOIN activity a ON a.id=c.activity_id WHERE c.teacher_id=? AND c.request_id=?').get(actor.teacher_id,b.requestId) as {name:string;activity_id:string;course_id:string|null}|undefined
  if(prior){
   if(prior.course_id!==courseId||prior.name!==name)return domainError('REQUEST_CONFLICT')
   const receipt=db.prepare('SELECT kind,digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?').get(prior.activity_id,b.requestId) as Receipt|undefined
   if(receipt?.kind==='activity-create-v2'){
    if(b.profile==='base'||b.rulesEdition===1||receipt.digest!==digest)return domainError('REQUEST_CONFLICT')
    return {...originalResponse(receipt,prior.activity_id),replayed:true}
   }
   if(receipt?.kind==='classroom-create'){
    // Reconstruct the old course wrapper before hashing. Standalone omitted edition was 1.
    const old=courseId?{...b,rulesVersion:'classroom-v1',rulesEdition:2}:b
    if(old.rulesVersion!=='classroom-v1'||old.profile!==undefined&&old.profile!=='extended')return domainError('REQUEST_CONFLICT')
    const original=canonicalDigest({actor:actor.teacher_id,operation:'classroom-create',name,profile:'extended',duration,rulesVersion:'classroom-v1',...(old.rulesEdition===2?{rulesEdition:2}:{})})
    if(receipt.digest!==original)return domainError('REQUEST_CONFLICT')
    return {...originalResponse(receipt,prior.activity_id),...(courseId?{courseId}:{}),replayed:true}
   }
   if(receipt?.kind==='create-intent'){
    if(b.rulesVersion!==undefined||b.rulesEdition!==undefined||receipt.digest!==JSON.stringify({profile:b.profile??'extended',durationSeconds:duration}))return domainError('REQUEST_CONFLICT')
   }else if(receipt||Object.keys(b).some(k=>!['name','requestId'].includes(k)))return domainError('CREATE_INTENT_UNVERIFIABLE')
   const original=db.prepare('SELECT id AS activityId,activity_code AS activityCode,name,phase,mode,bonus_profile AS profile FROM activity WHERE id=?').get(prior.activity_id) as Record<string,unknown>
   return {...original,replayed:true}
  }
  if(b.rulesEdition===1||b.profile==='base')return domainError('NEW_ACTIVITY_RULES_REQUIRED')
  let code:string|undefined
  for(let n=0;n<10;n++){const candidate=String(randomInt(1000000)).padStart(6,'0');if(!db.prepare("SELECT 1 FROM activity WHERE activity_code=? AND phase IN ('prepare','answer')").get(candidate)){code=candidate;break}}
  if(!code)return domainError('CODE_UNAVAILABLE')
  const id=randomUUID()
  db.prepare("INSERT INTO activity(id,activity_code,name,owner_teacher_id,mode,bonus_profile,duration_seconds,course_id) VALUES (?,?,?,?,'scoring-priority','extended',?,?)").run(id,code,name,actor.teacher_id,duration,courseId)
  // OpenSpec parity: new activities open every question at once by default; the teacher may switch to sequential before start.
  db.prepare("INSERT INTO activity_rules(activity_id,rules_edition,opening_mode,priority_policy) VALUES (?,2,'all','none')").run(id)
  const response={activityId:id,activityCode:code,name,phase:'prepare',mode:'scoring-priority',profile:'extended',rulesVersion:'classroom-v1',rulesEdition:2,...(courseId?{courseId}:{})}
  db.prepare('INSERT INTO create_operation VALUES (?,?,?,?,?)').run(actor.teacher_id,b.requestId,name,id,Date.now())
  db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,b.requestId,'activity-create-v2',digest,JSON.stringify(response))
  return {...response,replayed:false}
 }).immediate()
}

/** Persisted creation provenance, not deployment time or the current default. */
export function creationPolicyOrigin(db:Database.Database,id:string):'historical'|'fixed-v2-published' {
 const row=db.prepare(`SELECT r.response,a.id,a.owner_teacher_id,c.teacher_id,ar.rules_edition
  FROM operation_receipt r JOIN activity a ON a.id=r.activity_id
  LEFT JOIN create_operation c ON c.activity_id=r.activity_id AND c.request_id=r.request_id
  LEFT JOIN activity_rules ar ON ar.activity_id=a.id
  WHERE r.activity_id=? AND r.kind='activity-create-v2'`).all(id) as {response:string;id:string;owner_teacher_id:string;teacher_id:string;rules_edition:number}[]
 if(!row.length)return 'historical'
 if(row.length!==1)return domainError('POLICY_ORIGIN_INVALID')
 try{const r=row[0],v=JSON.parse(r.response);if(r.teacher_id!==r.owner_teacher_id||r.rules_edition!==2||v.activityId!==id||v.rulesEdition!==2||v.rulesVersion!=='classroom-v1')return domainError('POLICY_ORIGIN_INVALID')}catch{return domainError('POLICY_ORIGIN_INVALID')}
 return 'fixed-v2-published'
}
