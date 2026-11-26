import {randomUUID} from 'node:crypto'
import type Database from 'better-sqlite3'
import {record,uuid} from '../auth/validation.ts'
import {domainError} from '../activity/rules.ts'
import {canonicalDigest,replayReceipt} from '../http/teaching-routes.ts'
import {reconcileScores} from '../activity/score-components.ts'
import {publishedScores} from '../activity/teaching-snapshot.ts'

export function gradingBatch(db:Database.Database,id:string,teacherId:string,kind:string,data:Record<string,unknown>){
  if(!uuid(data.requestId))return domainError('INVALID_INPUT')
  const undo=kind==='grading-undo';if(undo&&(!uuid(data.batchId)||typeof data.expectedBatchRevision!=='number'||!Number.isSafeInteger(data.expectedBatchRevision)||data.expectedBatchRevision<0))return domainError('INVALID_INPUT');const scope=`classroom:${teacherId}:${kind}`
  const targets=undo?[]:Array.isArray(data.targets)?data.targets.map(raw=>{
    const t=record(raw,['groupId','expectedJudgmentRevision']);if(!t||typeof t.groupId!=='string'||typeof t.expectedJudgmentRevision!=='number'||!Number.isSafeInteger(t.expectedJudgmentRevision)||t.expectedJudgmentRevision<0)return domainError('INVALID_BATCH');return {groupId:t.groupId,expectedJudgmentRevision:t.expectedJudgmentRevision}
  }).sort((a,b)=>a.groupId<b.groupId?-1:a.groupId>b.groupId?1:0):[]
  if(!undo&&(!targets.length||targets.length>1000||new Set(targets.map(t=>t.groupId)).size!==targets.length||!['correct','incorrect'].includes(String(data.status))))return domainError('INVALID_BATCH')
  const digest=canonicalDigest(undo?{scope,id,batchId:data.batchId,expectedBatchRevision:data.expectedBatchRevision}:{scope,id,questionNo:data.questionNo,status:data.status,targets})
  const prior=replayReceipt(db,id,data.requestId,scope,digest);if(prior!==undefined)return prior
  const activity=db.prepare('SELECT phase,export_lock,result_revision FROM activity WHERE id=?').get(id) as {phase:string;export_lock:string|null;result_revision:number}
  if(!['answer','results'].includes(activity.phase))return domainError('WRONG_PHASE')
  if(activity.export_lock){const op=db.prepare('SELECT purpose FROM verified_export WHERE operation_id=?').get(activity.export_lock) as {purpose:string}|undefined;if(op?.purpose!=='display')return domainError('EXPORT_IN_PROGRESS')}
  let questionNo=String(data.questionNo??''),batchId=randomUUID(),changes:{groupId:string;beforeStatus:string;beforeRevision:number;afterStatus:string;afterRevision:number}[]=[]
  if(undo){
    const batch=db.prepare('SELECT status,question_no FROM grading_batch WHERE batch_id=? AND activity_id=? AND owner_teacher_id=?').get(String(data.batchId),id,teacherId) as {status:string;question_no:string}|undefined
    if(!batch)return domainError('NOT_FOUND')
    if(batch.status!=='applied'||data.expectedBatchRevision!==0)return domainError('VERSION_CONFLICT')
    questionNo=batch.question_no;batchId=String(data.batchId) as typeof batchId
    const items=db.prepare('SELECT group_id,before_status,after_revision FROM grading_batch_item WHERE batch_id=?').all(batchId) as {group_id:string;before_status:string;after_revision:number}[]
    changes=items.map(item=>{
      const current=db.prepare('SELECT status,revision FROM judgment WHERE activity_id=? AND group_id=? AND question_no=?').get(id,item.group_id,questionNo) as {status:string;revision:number}|undefined
      if(!current||current.revision!==item.after_revision)return domainError('VERSION_CONFLICT')
      return {groupId:item.group_id,beforeStatus:current.status,beforeRevision:current.revision,afterStatus:item.before_status,afterRevision:current.revision+Number(current.status!==item.before_status)}
    })
  }else{
    changes=targets.map(target=>{
      const current=db.prepare('SELECT status,revision FROM judgment WHERE activity_id=? AND group_id=? AND question_no=?').get(id,target.groupId,questionNo) as {status:string;revision:number}|undefined
      if(!current)return domainError('NOT_FOUND')
      if(current.revision!==target.expectedJudgmentRevision)return domainError('VERSION_CONFLICT')
      return {groupId:target.groupId,beforeStatus:current.status,beforeRevision:current.revision,afterStatus:String(data.status),afterRevision:current.revision+Number(current.status!==data.status)}
    })
  }
  if((db.prepare('SELECT status FROM question_round WHERE activity_id=? AND question_no=?').get(id,questionNo) as {status:string}|undefined)?.status!=='closed')return domainError('ROUND_CLOSED')
  const before=JSON.stringify(publishedScores(db,id)),changed=changes.some(t=>t.beforeStatus!==t.afterStatus),resultRevision=activity.result_revision+Number(changed),time=Number(data.time??Date.now())
  const auditRole=db.prepare('SELECT 1 FROM activity WHERE id=? AND owner_teacher_id=?').get(id,teacherId)?'owner':'ta'
  for(const target of changes)if(target.beforeStatus!==target.afterStatus){db.prepare('UPDATE judgment SET status=?,revision=? WHERE activity_id=? AND group_id=? AND question_no=?').run(target.afterStatus,target.afterRevision,id,target.groupId,questionNo);db.prepare('INSERT INTO judgment_audit VALUES (?,?,?,?,?,?,?,?,?)').run(randomUUID(),id,target.groupId,questionNo,target.afterStatus,target.afterRevision,teacherId,auditRole,time)}
  if(changed){reconcileScores(db,id,questionNo,resultRevision,data.requestId,undo?'undo':'batch',time);db.prepare('UPDATE activity SET result_revision=? WHERE id=?').run(resultRevision,id)}
  if(before!==JSON.stringify(publishedScores(db,id)))db.prepare('UPDATE activity_rules SET public_version=public_version+1 WHERE activity_id=?').run(id)
  if(undo)db.prepare("UPDATE grading_batch SET status='undone',undone_at=? WHERE batch_id=?").run(time,batchId)
  else{
    db.prepare("INSERT INTO grading_batch VALUES (?,?,?,?,?,?,'applied',?,?,?,NULL)").run(batchId,id,teacherId,data.requestId,digest,questionNo,activity.result_revision,resultRevision,time)
    for(const target of changes)db.prepare('INSERT INTO grading_batch_item VALUES (?,?,?,?,?,?,?,?)').run(batchId,id,target.groupId,questionNo,target.beforeStatus,target.beforeRevision,target.afterStatus,target.afterRevision)
  }
  const response={batchId,targetCount:changes.length,resultRevision,batchRevision:undo?1:0}
  db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,data.requestId,scope,digest,JSON.stringify(response))
  return response
}
