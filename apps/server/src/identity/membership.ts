import type Database from 'better-sqlite3'
import {randomUUID} from 'node:crypto'
import {domainError} from '../activity/rules.ts'
import {uuid} from '../auth/validation.ts'
import {canonicalDigest} from '../http/teaching-routes.ts'
import {teacherHistory,teacherHistoryDetail,studentHistory,studentHistoryDetail} from './history.ts'

export type HistorySession={identityId:string;role:'teacher'|'student';sub:string;displayName:string|null;teacherId:string|null}

/** Valid, unrevoked history session for this role; the role cookie path keeps teacher and student sessions apart. */
export function historySession(db:Database.Database,tokenHash:unknown,role:'teacher'|'student',now=Date.now()):HistorySession|undefined{
 if(typeof tokenHash!=='string')return undefined
 return db.prepare(`SELECT h.identity_id AS identityId,h.role,i.sub,i.display_name AS displayName,t.teacher_id AS teacherId FROM history_session h JOIN google_identity i ON i.id=h.identity_id
  LEFT JOIN teacher_identity t ON t.identity_id=i.id LEFT JOIN teacher tt ON tt.id=t.teacher_id AND tt.state='active'
  WHERE h.token_hash=? AND h.role=? AND h.revoked_at IS NULL AND h.expires_at>?`).get(tokenHash,role,now) as HistorySession|undefined
}

function requireHistory(db:Database.Database,d:Record<string,unknown>,role:'teacher'|'student'){
 const session=historySession(db,d.historyHash,role,Number(d.now??Date.now()))
 if(!session)return domainError('HISTORY_LOGIN_REQUIRED')
 if(role==='teacher'&&!session.teacherId)return domainError('TEACHER_NOT_LINKED')
 return session
}

/** Re-verifies the original group session and its credential revision at the moment of binding. */
function verifiedGroup(db:Database.Database,sessionHash:unknown,activityId:unknown,expectedRevision:unknown,now:number){
 if(typeof sessionHash!=='string'||typeof activityId!=='string')return domainError('GROUP_SESSION_REQUIRED')
 const row=db.prepare(`SELECT s.group_id AS groupId,c.credential_revision AS revision FROM session s JOIN student_session_guard g ON g.token_hash=s.token_hash
  JOIN group_credential c ON c.activity_id=s.activity_id AND c.group_id=s.group_id
  WHERE s.token_hash=? AND s.role='student' AND s.activity_id=? AND s.expires_at>? AND g.credential_revision=c.credential_revision`).get(sessionHash,activityId,now) as {groupId:string;revision:number}|undefined
 if(!row)return domainError('GROUP_SESSION_REQUIRED')
 if(row.revision!==expectedRevision)return domainError('VERSION_CONFLICT')
 return row
}

function bindMembership(db:Database.Database,identityId:string,activityId:string,groupId:string,revision:number,now:number){
 const existing=db.prepare('SELECT membership_id AS id FROM identity_membership WHERE identity_id=? AND activity_id=? AND group_id=?').get(identityId,activityId,groupId) as {id:string}|undefined
 if(existing){db.prepare('UPDATE identity_membership SET revoked_at=NULL,verified_at=?,verified_credential_revision=? WHERE membership_id=?').run(now,revision,existing.id);return existing.id}
 const id=randomUUID()
 db.prepare('INSERT INTO identity_membership VALUES (?,?,?,?,?,?,NULL)').run(id,identityId,activityId,groupId,now,revision)
 return id
}

/** Callback commit; every purpose re-checks the server-side session it was started from (U2 matrix). */
function complete(db:Database.Database,d:Record<string,unknown>){
 const now=Number(d.now??Date.now()),role=d.role as 'teacher'|'student',purpose=String(d.purpose)
 if(typeof d.sub!=='string'||!d.sub||d.sub.length>255||typeof d.historyTokenHash!=='string')return domainError('INVALID_INPUT')
 const previous=typeof d.existingHistoryHash==='string'?historySession(db,d.existingHistoryHash,role,now):undefined
 if(purpose==='group-bind'&&previous&&previous.sub!==d.sub)return domainError('IDENTITY_MISMATCH')
 db.prepare('INSERT INTO google_identity(id,sub,display_name,created_at) VALUES (?,?,?,?) ON CONFLICT(provider,sub) DO UPDATE SET display_name=excluded.display_name').run(randomUUID(),d.sub,typeof d.displayName==='string'?d.displayName:null,now)
 const identity=db.prepare("SELECT id FROM google_identity WHERE provider='google' AND sub=?").get(d.sub) as {id:string}
 let membershipId:string|undefined
 if(role==='teacher'){
  const linked=db.prepare('SELECT teacher_id FROM teacher_identity WHERE identity_id=?').get(identity.id) as {teacher_id:string}|undefined
  if(purpose==='teacher-link'){
   const teacher=db.prepare("SELECT s.teacher_id FROM session s JOIN teacher t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.role='teacher' AND s.expires_at>? AND t.state='active'").get(String(d.initiatorSessionHash??''),now) as {teacher_id:string}|undefined
   if(!teacher)return domainError('LOGIN_REQUIRED')
   const current=db.prepare('SELECT identity_id FROM teacher_identity WHERE teacher_id=?').get(teacher.teacher_id) as {identity_id:string}|undefined
   if(linked&&linked.teacher_id!==teacher.teacher_id||current&&current.identity_id!==identity.id)return domainError('TEACHER_ALREADY_LINKED')
   if(!linked)db.prepare('INSERT INTO teacher_identity VALUES (?,?,?)').run(teacher.teacher_id,identity.id,now)
  // 008: any Google account may sign in on the teacher side (administrators, granted teachers, assistants); management rights still come only from a link or a grant.
  }else if(purpose!=='login')return domainError('TEACHER_NOT_LINKED')
 }else if(purpose==='group-bind'){
  const group=verifiedGroup(db,d.initiatorSessionHash,d.activityId,d.credentialRevision,now)
  if(group.groupId!==d.groupId)return domainError('GROUP_SESSION_REQUIRED')
  membershipId=bindMembership(db,identity.id,String(d.activityId),group.groupId,group.revision,now)
 }else if(purpose!=='login')return domainError('INVALID_INPUT')
 if(typeof d.existingHistoryHash==='string')db.prepare('UPDATE history_session SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL').run(now,d.existingHistoryHash)
 db.prepare('INSERT INTO history_session VALUES (?,?,?,?,NULL)').run(d.historyTokenHash,identity.id,role,Number(d.expires))
 return {identityId:identity.id,...(membershipId?{membershipId}:{})}
}

export function identityOperation(db:Database.Database,kind:string,d:Record<string,unknown>):unknown{
 return db.transaction(()=>{
  const now=Number(d.now??Date.now())
  if(kind==='complete')return complete(db,d)
  if(kind==='me'){
   const role=d.role as 'teacher'|'student',session=historySession(db,d.historyHash,role,now)
   return session?{signedIn:true,displayName:session.displayName,...(role==='teacher'?{teacherLinked:Boolean(session.teacherId)}:{})}:{signedIn:false}
  }
  if(kind==='logout'){
   const role=d.role as 'teacher'|'student'
   if(typeof d.historyHash==='string')db.prepare('UPDATE history_session SET revoked_at=? WHERE token_hash=? AND role=? AND revoked_at IS NULL').run(now,d.historyHash,role)
   // Logout revokes the role's current group/teacher session too; verified memberships stay (FR-018).
   if(typeof d.roleSessionHash==='string')db.prepare('DELETE FROM session WHERE token_hash=? AND role=?').run(d.roleSessionHash,role)
   return {signedOut:true}
  }
  if(kind==='teacher-history')return teacherHistory(db,requireHistory(db,d,'teacher'),(d.query??{}) as Record<string,unknown>)
  if(kind==='teacher-history-detail')return teacherHistoryDetail(db,requireHistory(db,d,'teacher'),String(d.activityId))
  if(kind==='student-history')return studentHistory(db,requireHistory(db,d,'student'),(d.query??{}) as Record<string,unknown>)
  if(kind==='student-history-detail')return studentHistoryDetail(db,requireHistory(db,d,'student'),String(d.activityId),d.membershipId)
  if(kind==='bind'){
   const history=requireHistory(db,d,'student')
   if(!uuid(d.requestId)||typeof d.expectedCredentialRevision!=='number')return domainError('INVALID_INPUT')
   const scope=`identity:${history.identityId}:bind`,digest=canonicalDigest({scope,activityId:d.activityId,expectedCredentialRevision:d.expectedCredentialRevision})
   const prior=db.prepare('SELECT kind,digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?').get(String(d.activityId),d.requestId) as {kind:string;digest:string;response:string}|undefined
   // Revoked sessions cannot replay an old receipt: the group session is verified before replay.
   const group=verifiedGroup(db,d.sessionHash,d.activityId,d.expectedCredentialRevision,now)
   if(prior){if(prior.kind!==scope||prior.digest!==digest)return domainError('REQUEST_CONFLICT');return JSON.parse(prior.response)}
   const response={membershipId:bindMembership(db,history.identityId,String(d.activityId),group.groupId,group.revision,now)}
   db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(String(d.activityId),d.requestId,scope,digest,JSON.stringify(response))
   return response
  }
  if(kind==='unlink'){
   const history=requireHistory(db,d,'student')
   if(!uuid(d.membershipId))return domainError('NOT_FOUND')
   const changed=db.prepare('UPDATE identity_membership SET revoked_at=COALESCE(revoked_at,?) WHERE membership_id=? AND identity_id=? AND activity_id=?').run(now,d.membershipId,history.identityId,String(d.activityId))
   if(changed.changes!==1)return domainError('NOT_FOUND')
   return {unlinked:true}
  }
  return domainError('INVALID_OPERATION')
 }).immediate()
}
