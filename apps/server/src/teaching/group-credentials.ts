import type Database from 'better-sqlite3'
import {randomUUID} from 'node:crypto'
import {classroomRules,domainError} from '../activity/rules.ts'

export function groupPasswordValid(value:unknown):value is string {
  return typeof value==='string'&&Array.from(value).length>=6&&Array.from(value).length<=64&&Boolean(value.trim())&&!/[\p{Cc}]/u.test(value)
}

export function commitGroupJoin(db:Database.Database,id:string,data:Record<string,unknown>) {
  if(!classroomRules(db,id))return domainError('NOT_FOUND')
  // 008: course activities are joined only through a Google account's course group.
  if((db.prepare('SELECT course_id FROM activity WHERE id=?').get(id) as {course_id:string|null}|undefined)?.course_id)return domainError('COURSE_LOGIN_REQUIRED')
  const candidates=db.prepare("SELECT id,phase FROM activity WHERE activity_code=? AND phase IN ('prepare','answer')").all(String(data.activityCode)) as {id:string;phase:string}[]
  if(candidates.length!==1||candidates[0].id!==id)return domainError(candidates.length>1?'AMBIGUOUS_CODE':'JOIN_CLOSED')
  const group=db.prepare('SELECT g.id,c.credential_revision FROM activity_group g LEFT JOIN group_credential c ON c.activity_id=g.activity_id AND c.group_id=g.id WHERE g.activity_id=? AND g.normalized_name=?').get(id,String(data.groupName)) as {id:string;credential_revision:number}|undefined
  let groupId:string,revision:number
  if(group){
    if(data.expectedGroupId!==group.id||data.expectedCredentialRevision!==group.credential_revision)return domainError('VERSION_CONFLICT')
    if(data.verified!==true)return domainError('GROUP_PASSWORD_INCORRECT')
    groupId=group.id;revision=group.credential_revision
  }else{
    if(data.expectedGroupId!==null||data.confirmCreate!==true||typeof data.newHash!=='string'||!/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(data.newHash))return domainError('GROUP_CREATE_CONFIRM_REQUIRED')
    groupId=randomUUID();revision=1
    db.prepare('INSERT INTO activity_group VALUES (?,?,?,?)').run(id,groupId,String(data.groupName),String(data.groupName))
    db.prepare('INSERT INTO group_credential VALUES (?,?,?,1,?,?,NULL)').run(id,groupId,data.newHash,Date.now(),Date.now())
  }
  if(typeof data.tokenHash!=='string'||typeof data.expires!=='number')return domainError('INVALID_INPUT')
  db.prepare("INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,?,?)").run(data.tokenHash,data.expires,id,groupId)
  const localGeneration=randomUUID()
  db.prepare('INSERT INTO student_session_guard VALUES (?,?,?)').run(data.tokenHash,revision,localGeneration)
  if(!group&&(classroomRules(db,id)?.public_scores_enabled??0)===1)db.prepare('UPDATE activity_rules SET public_version=public_version+1 WHERE activity_id=?').run(id)
  return {activityId:id,groupId,localGeneration,groupName:String(data.groupName),rulesVersion:'classroom-v1',mode:'scoring-priority'}
}

export function commitPasswordReset(db:Database.Database,id:string,teacherId:string,data:Record<string,unknown>) {
  const credential=db.prepare('SELECT credential_revision FROM group_credential WHERE activity_id=? AND group_id=?').get(id,String(data.groupId)) as {credential_revision:number}|undefined
  if(!credential)return domainError('NOT_FOUND')
  if(credential.credential_revision!==data.expectedCredentialRevision)return domainError('VERSION_CONFLICT')
  if(typeof data.newHash!=='string'||!/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(data.newHash))return domainError('INVALID_INPUT')
  db.prepare('UPDATE group_credential SET scrypt_hash=?,credential_revision=credential_revision+1,updated_at=?,reset_by_teacher_id=? WHERE activity_id=? AND group_id=?').run(data.newHash,Date.now(),teacherId,id,String(data.groupId))
  db.prepare("DELETE FROM session WHERE activity_id=? AND group_id=? AND role='student'").run(id,String(data.groupId))
  return {credentialRevision:credential.credential_revision+1}
}
