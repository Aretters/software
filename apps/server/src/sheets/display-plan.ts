import type Database from 'better-sqlite3'
import {createHash,randomUUID} from 'node:crypto'
import {syncDestinationBlockers,releaseDestination} from './destination-lock.ts'
import {scheduleDisplay} from './display-outbox.ts'
import {classroomRules,domainError} from '../activity/rules.ts'

/** Writer-only display plan state. Google I/O happens outside, in DisplayWorker; nothing here waits on the network. */
export type DisplayItem={questionNo:string;row:number;col:number;baseline:string|number|boolean|null;before:string|number|boolean|null;expected:string|number|boolean|null;expectedDesiredRevision:number;provisional:boolean}
export type DisplayPlan={operationId:string;fence:number;activityId:string;ownerTeacherId:string;spreadsheetId:string;sheetTitle:string;sheetId:number;fingerprint:string;generation:number;items:DisplayItem[];layout:{questionNo:string;row:number;col:number;baseline:string|number|boolean|null}[]}
type Op={operation_id:string;activity_id:string;fence:number;lease_expires_at:number;mutation_issued:number;status:string;purpose:string;display_generation:number|null}

export const displayLeaseMs=60_000
const retryMs={failed:5_000,auth:5_000,conflict:30_000} as const
const parse=(json:string|null)=>json===null?null:JSON.parse(json) as string|number|boolean|null

/** Latest value this system has verified in the target cell, across formal and display operations, ordered by the shared fence. */
export function lastVerifiedValue(db:Database.Database,activityId:string,questionNo:string){
 const row=db.prepare(`SELECT v FROM (
  SELECT c.last_verified_json AS v,e.fence FROM verified_export_cell c JOIN verified_export e ON e.operation_id=c.operation_id WHERE e.activity_id=? AND e.status='success' AND c.question_no=? AND c.last_verified_json IS NOT NULL
  UNION ALL SELECT i.verified_value_json AS v,e.fence FROM display_plan_item i JOIN verified_export e ON e.operation_id=i.operation_id WHERE e.activity_id=? AND e.status='success' AND i.question_no=? AND i.verified_value_json IS NOT NULL
 ) ORDER BY fence DESC LIMIT 1`).get(activityId,questionNo,activityId,questionNo) as {v:string}|undefined
 return row?{value:parse(row.v)}:undefined
}

function operation(db:Database.Database,id:string){return db.prepare('SELECT * FROM verified_export WHERE operation_id=?').get(id) as Op|undefined}
function blockSelections(db:Database.Database,id:string,state:'blocked-auth'|'blocked-unknown'){db.prepare(`UPDATE display_selection SET state=? WHERE activity_id=? AND state NOT IN ('synced','disabled')`).run(state,id)}
function allDisabled(db:Database.Database,id:string){return !db.prepare("SELECT 1 FROM display_selection WHERE activity_id=? AND state<>'disabled'").get(id)}

/** A lost lease never unlocks by elapsed time alone: an issued mutation becomes unknown and keeps the barrier. */
function recoverLeases(db:Database.Database,now:number){
 for(const op of db.prepare("SELECT e.* FROM verified_export e WHERE e.purpose='display' AND e.status='pending' AND e.lease_expires_at<=?").all(now) as Op[]){
  if(op.mutation_issued)db.prepare("UPDATE verified_export SET status='unknown' WHERE operation_id=?").run(op.operation_id)
  else{db.prepare("UPDATE verified_export SET status='failed' WHERE operation_id=?").run(op.operation_id);db.prepare('UPDATE activity SET export_lock=NULL WHERE id=? AND export_lock=?').run(op.activity_id,op.operation_id)}
 }
 // Also covers a display operation that another writer path (formal lease check, restart recovery) already classified.
 for(const box of db.prepare("SELECT activity_id FROM display_outbox WHERE state='running'").all() as {activity_id:string}[]){
  if(db.prepare("SELECT 1 FROM verified_export WHERE activity_id=? AND purpose='display' AND status='pending'").get(box.activity_id))continue
  if(db.prepare("SELECT 1 FROM verified_export WHERE activity_id=? AND purpose='display' AND status='unknown'").get(box.activity_id)){blockSelections(db,box.activity_id,'blocked-unknown');db.prepare("UPDATE display_outbox SET state='blocked',next_attempt_at=0 WHERE activity_id=?").run(box.activity_id)}
  else db.prepare("UPDATE display_outbox SET state='waiting',next_attempt_at=? WHERE activity_id=?").run(now+retryMs.failed,box.activity_id)
 }
 syncDestinationBlockers(db)
}

/** Startup: nothing is in flight after a restart, so any running entry must be reclassified from its persisted operation. */
export function recoverDisplay(db:Database.Database,now=Date.now()){
 db.transaction(()=>{
  for(const box of db.prepare("SELECT activity_id FROM display_outbox WHERE state='running'").all() as {activity_id:string}[]){
   const unknown=db.prepare("SELECT 1 FROM verified_export WHERE activity_id=? AND purpose='display' AND status='unknown'").get(box.activity_id)
   if(unknown)blockSelections(db,box.activity_id,'blocked-unknown')
   db.prepare("UPDATE display_outbox SET state=?,next_attempt_at=? WHERE activity_id=?").run(unknown?'blocked':'waiting',now+500,box.activity_id)
  }
 })()
}

function claim(db:Database.Database,now:number):DisplayPlan|null{
 recoverLeases(db,now)
 for(const box of db.prepare("SELECT activity_id FROM display_outbox WHERE state='blocked' AND next_attempt_at>0 AND next_attempt_at<=?").all(now) as {activity_id:string}[])scheduleDisplay(db,box.activity_id,now)
 if(db.prepare("SELECT 1 FROM display_outbox WHERE state='running'").get())return null
 for(;;){
  const box=db.prepare("SELECT * FROM display_outbox WHERE state='waiting' AND next_attempt_at<=? ORDER BY next_attempt_at,activity_id LIMIT 1").get(now) as {activity_id:string;spreadsheet_id:string;sheet_id:number;desired_generation:number}|undefined
  if(!box)return null
  const id=box.activity_id
  const a=db.prepare('SELECT * FROM activity WHERE id=?').get(id) as {owner_teacher_id:string;export_lock:string|null;export_fence:number;result_revision:number;spreadsheet_id:string|null;sheet_title:string|null;sheet_id:number|null;import_fingerprint:string|null}
  const rules=classroomRules(db,id)
  const reserved=db.prepare('SELECT 1 FROM sheet_destination_reservation WHERE spreadsheet_id=? AND sheet_id=? AND owner_activity_id=? AND released_at IS NULL').get(box.spreadsheet_id,box.sheet_id,id)
  if(!rules?.live_sheet_enabled||!reserved||a.spreadsheet_id!==box.spreadsheet_id||a.sheet_id!==box.sheet_id||!a.sheet_title||!a.import_fingerprint||allDisabled(db,id)){
   db.prepare("UPDATE display_selection SET state='disabled' WHERE activity_id=?").run(id);db.prepare("UPDATE display_outbox SET state='idle' WHERE activity_id=?").run(id);continue
  }
  if(a.export_lock){db.prepare("UPDATE display_outbox SET state='blocked',next_attempt_at=? WHERE activity_id=?").run(now+retryMs.failed,id);continue}
  syncDestinationBlockers(db)
  if(db.prepare('SELECT 1 FROM sheet_destination_blocker WHERE spreadsheet_id=? AND sheet_id=?').get(box.spreadsheet_id,box.sheet_id)){blockSelections(db,id,'blocked-unknown');db.prepare("UPDATE display_outbox SET state='blocked',next_attempt_at=? WHERE activity_id=?").run(now+retryMs.conflict,id);continue}
  const mapped=db.prepare(`SELECT q.question_no AS questionNo,q.target_row AS row,q.target_col AS col,q.baseline_cell,s.desired_value_json,s.desired_revision,s.provisional_marker,s.source_group_id,s.state FROM question q LEFT JOIN display_selection s ON s.activity_id=q.activity_id AND s.question_no=q.question_no
   WHERE q.activity_id=? AND q.sheet_id=? AND q.target_row IS NOT NULL AND q.target_col IS NOT NULL ORDER BY q.target_row,q.target_col`).all(id,box.sheet_id) as {questionNo:string;row:number;col:number;baseline_cell:string|null;desired_value_json:string|null;desired_revision:number|null;provisional_marker:number|null;source_group_id:string|null;state:string|null}[]
  const targets=mapped.filter(q=>q.desired_value_json!==null&&q.state!=='disabled')
  if(!targets.length){db.prepare("UPDATE display_outbox SET state='idle' WHERE activity_id=?").run(id);continue}
  const operationId=randomUUID(),fence=a.export_fence+1
  const items:DisplayItem[]=targets.map(q=>{const baseline=parse(q.baseline_cell);return {questionNo:q.questionNo,row:q.row,col:q.col,baseline,before:lastVerifiedValue(db,id,q.questionNo)?.value??baseline,expected:parse(q.desired_value_json),expectedDesiredRevision:q.desired_revision!,provisional:q.provisional_marker===1}})
  const digest=createHash('sha256').update(JSON.stringify([2,box.desired_generation,items])).digest('hex')
  db.prepare("INSERT INTO verified_export(operation_id,activity_id,fence,result_revision,target_digest,lease_expires_at,request_id,request_digest,created_at,purpose,display_generation) VALUES (?,?,?,?,?,?,?,?,?,'display',?)")
   .run(operationId,id,fence,a.result_revision,digest,now+displayLeaseMs,operationId,digest,now,box.desired_generation)
  for(const [index,item] of items.entries())db.prepare('INSERT INTO display_plan_item(operation_id,activity_id,question_no,spreadsheet_id,sheet_id,target_row,target_col,expected_desired_revision,source_group_id,typed_before_json,typed_expected_json,provisional_marker) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
   .run(operationId,id,item.questionNo,box.spreadsheet_id,box.sheet_id,item.row,item.col,item.expectedDesiredRevision,targets[index].source_group_id,JSON.stringify(item.before),JSON.stringify(item.expected),Number(item.provisional))
  db.prepare('UPDATE activity SET export_lock=?,export_fence=? WHERE id=?').run(operationId,fence,id)
  db.prepare("UPDATE display_outbox SET state='running' WHERE activity_id=?").run(id)
  syncDestinationBlockers(db)
  return {operationId,fence,activityId:id,ownerTeacherId:a.owner_teacher_id,spreadsheetId:box.spreadsheet_id,sheetTitle:a.sheet_title,sheetId:box.sheet_id,fingerprint:a.import_fingerprint,generation:box.desired_generation,items,layout:mapped.map(q=>({questionNo:q.questionNo,row:q.row,col:q.col,baseline:parse(q.baseline_cell)}))}
 }
}

function current(db:Database.Database,d:Record<string,unknown>){
 const op=operation(db,String(d.operationId))
 if(!op||op.purpose!=='display')return domainError('NOT_FOUND')
 const lock=db.prepare('SELECT export_lock FROM activity WHERE id=?').get(op.activity_id) as {export_lock:string|null}
 if(lock.export_lock!==op.operation_id||op.fence!==d.fence)return domainError('EXPORT_STALE')
 return op
}

/** CAS per question: an older plan may record evidence, but only marks synced when the selection still wants exactly that version. */
function applyVerified(db:Database.Database,op:Op,verified:Record<string,unknown>,now:number){
 const items=db.prepare('SELECT question_no,expected_desired_revision,typed_expected_json,provisional_marker FROM display_plan_item WHERE operation_id=?').all(op.operation_id) as {question_no:string;expected_desired_revision:number;typed_expected_json:string;provisional_marker:number}[]
 for(const item of items){
  if(!(item.question_no in verified)||JSON.stringify(verified[item.question_no]??null)!==item.typed_expected_json)return false
 }
 for(const item of items){
  db.prepare('UPDATE display_plan_item SET verified_value_json=?,verified_at=? WHERE operation_id=? AND question_no=?').run(item.typed_expected_json,now,op.operation_id,item.question_no)
  db.prepare(`UPDATE display_selection SET last_verified_revision=?,last_verified_json=?,state=CASE WHEN state='disabled' THEN 'disabled' WHEN desired_revision=? AND desired_value_json=? AND provisional_marker=? THEN 'synced' ELSE state END
   WHERE activity_id=? AND question_no=? AND (last_verified_revision IS NULL OR last_verified_revision<=?)`).run(item.expected_desired_revision,item.typed_expected_json,item.expected_desired_revision,item.typed_expected_json,item.provisional_marker,op.activity_id,item.question_no,item.expected_desired_revision)
 }
 return true
}

function settle(db:Database.Database,op:Op,now:number){
 db.prepare('UPDATE activity SET export_lock=NULL WHERE id=? AND export_lock=?').run(op.activity_id,op.operation_id)
 syncDestinationBlockers(db)
 const box=db.prepare('SELECT desired_generation,processed_generation FROM display_outbox WHERE activity_id=?').get(op.activity_id) as {desired_generation:number;processed_generation:number}
 const unsynced=db.prepare("SELECT 1 FROM display_selection WHERE activity_id=? AND state NOT IN ('synced','disabled')").get(op.activity_id)
 if(allDisabled(db,op.activity_id)||(!unsynced&&box.processed_generation===box.desired_generation)){db.prepare("UPDATE display_outbox SET state='idle' WHERE activity_id=?").run(op.activity_id);return}
 db.prepare("UPDATE display_outbox SET state='waiting',next_attempt_at=? WHERE activity_id=?").run(now+500,op.activity_id)
 scheduleDisplay(db,op.activity_id,now)
}

export function displayWorkerOperation(db:Database.Database,kind:string,d:Record<string,unknown>):unknown{
 return db.transaction(()=>{
  const now=Number(d.now??Date.now())
  if(kind==='claim')return claim(db,now)
  const op=current(db,d)
  if(kind==='renew'){if(op.status!=='pending'||op.lease_expires_at<=now)return domainError('EXPORT_STALE');db.prepare('UPDATE verified_export SET lease_expires_at=? WHERE operation_id=?').run(now+displayLeaseMs,op.operation_id);return true}
  if(kind==='issued'){if(op.status!=='pending'||op.lease_expires_at<=now)return domainError('EXPORT_STALE');db.prepare('UPDATE verified_export SET mutation_issued=1 WHERE operation_id=?').run(op.operation_id);db.prepare("INSERT INTO export_audit(operation_id,event,created_at) VALUES (?,'unresolved-mutation',?)").run(op.operation_id,now);return true}
  if(kind==='terminal'){db.prepare("DELETE FROM export_audit WHERE operation_id=? AND event='unresolved-mutation'").run(op.operation_id);db.prepare("INSERT INTO export_audit(operation_id,event,created_at) VALUES (?,'remote-completed',?)").run(op.operation_id,now);return true}
  if(kind==='finish'){
   const status=String(d.status)
   if(op.status!=='pending'&&!(op.status==='unknown'&&d.recovery===true))return domainError('EXPORT_STALE')
   if(status==='success'){
    if(db.prepare("SELECT 1 FROM export_audit WHERE operation_id=? AND event='unresolved-mutation'").get(op.operation_id)||!applyVerified(db,op,(d.verified??{}) as Record<string,unknown>,now))return domainError('READBACK_MISMATCH')
    db.prepare("UPDATE verified_export SET status='success' WHERE operation_id=?").run(op.operation_id)
    db.prepare('UPDATE display_outbox SET processed_generation=MAX(processed_generation,?) WHERE activity_id=?').run(op.display_generation??0,op.activity_id)
    settle(db,op,now);return {status:'success'}
   }
   // A definite HTTP rejection after "issued" is terminal evidence that Google applied nothing; anything else stays unknown.
   const rejected=d.rejected===true&&!db.prepare("SELECT 1 FROM export_audit WHERE operation_id=? AND event='unresolved-mutation'").get(op.operation_id)
   if(status==='unknown'||op.mutation_issued&&!rejected){
    db.prepare("UPDATE verified_export SET status='unknown',mutation_issued=1 WHERE operation_id=?").run(op.operation_id)
    blockSelections(db,op.activity_id,'blocked-unknown');syncDestinationBlockers(db)
    db.prepare("UPDATE display_outbox SET state='blocked',next_attempt_at=0 WHERE activity_id=?").run(op.activity_id)
    return {status:'unknown'}
   }
   const reason=status==='auth'?'auth':status==='conflict'?'conflict':'failed'
   db.prepare("UPDATE verified_export SET status='failed' WHERE operation_id=?").run(op.operation_id)
   db.prepare('UPDATE activity SET export_lock=NULL WHERE id=? AND export_lock=?').run(op.activity_id,op.operation_id)
   syncDestinationBlockers(db)
   if(reason==='auth')blockSelections(db,op.activity_id,'blocked-auth')
   if(reason==='conflict')blockSelections(db,op.activity_id,'blocked-unknown')
   db.prepare("UPDATE display_outbox SET state=?,next_attempt_at=? WHERE activity_id=?").run(allDisabled(db,op.activity_id)?'idle':'blocked',now+retryMs[reason],op.activity_id)
   return {status:'failed',reason}
  }
  return domainError('INVALID_OPERATION')
 }).immediate()
}

/** Read-only recovery of an unknown display write; only trusted terminal evidence plus full readback can close it. */
export function displayRecoveryData(db:Database.Database,id:string,operationId:string){
 const op=operation(db,operationId)
 if(!op||op.activity_id!==id||op.purpose!=='display')return domainError('NOT_FOUND')
 const a=db.prepare('SELECT spreadsheet_id,sheet_title,sheet_id,import_fingerprint,export_lock FROM activity WHERE id=?').get(id) as {spreadsheet_id:string;sheet_title:string;sheet_id:number;import_fingerprint:string;export_lock:string|null}
 const items=(db.prepare('SELECT question_no AS questionNo,target_row AS row,target_col AS col,typed_before_json,typed_expected_json FROM display_plan_item WHERE operation_id=? ORDER BY target_row,target_col').all(operationId) as {questionNo:string;row:number;col:number;typed_before_json:string;typed_expected_json:string}[]).map(i=>({questionNo:i.questionNo,row:i.row,col:i.col,before:parse(i.typed_before_json),expected:parse(i.typed_expected_json)}))
 const layout=(db.prepare('SELECT question_no AS questionNo,target_row AS row,target_col AS col,baseline_cell FROM question WHERE activity_id=? AND sheet_id=? AND target_row IS NOT NULL ORDER BY target_row,target_col').all(id,a.sheet_id) as {questionNo:string;row:number;col:number;baseline_cell:string|null}[]).map(q=>({questionNo:q.questionNo,row:q.row,col:q.col,baseline:parse(q.baseline_cell)}))
 return {operationId,fence:op.fence,status:op.status,locked:a.export_lock===operationId,spreadsheetId:a.spreadsheet_id,sheetTitle:a.sheet_title,sheetId:a.sheet_id,fingerprint:a.import_fingerprint,items,layout,terminal:!db.prepare("SELECT 1 FROM export_audit WHERE operation_id=? AND event='unresolved-mutation'").get(operationId)}
}

export function displayRecoveryFinish(db:Database.Database,id:string,operationId:string,result:'success'|'failed',verified:Record<string,unknown>,now=Date.now()){
 const op=operation(db,operationId)
 if(!op||op.activity_id!==id||op.purpose!=='display'||op.status!=='unknown')return domainError('EXPORT_STATE')
 if(db.prepare("SELECT 1 FROM export_audit WHERE operation_id=? AND event='unresolved-mutation'").get(operationId))return domainError('EXPORT_UNKNOWN')
 if(result==='success'){
  if(!applyVerified(db,op,verified,now))return domainError('READBACK_MISMATCH')
  db.prepare('UPDATE display_outbox SET processed_generation=MAX(processed_generation,?) WHERE activity_id=?').run(op.display_generation??0,id)
 }
 db.prepare('UPDATE verified_export SET status=? WHERE operation_id=?').run(result,operationId)
 db.prepare("UPDATE display_selection SET state='pending' WHERE activity_id=? AND state='blocked-unknown'").run(id)
 settle(db,op,now)
 return {status:result}
}

/** Teacher commands; caller already verified the owner inside the same writer transaction. */
export function displayCommand(db:Database.Database,id:string,kind:string,d:Record<string,unknown>){
 const rules=classroomRules(db,id)!,now=Number(d.time??Date.now())
 if(!rules.live_sheet_enabled)return domainError('DISPLAY_DISABLED')
 const reservation=db.prepare('SELECT reservation_revision,released_at FROM sheet_destination_reservation WHERE owner_activity_id=? ORDER BY enabled_at DESC LIMIT 1').get(id) as {reservation_revision:number;released_at:number|null}|undefined
 if(!reservation)return domainError('DISPLAY_DISABLED')
 if(kind==='display-pause'){
  if(reservation.reservation_revision!==d.expectedRevision)return domainError('VERSION_CONFLICT')
  db.prepare("UPDATE display_selection SET state='disabled' WHERE activity_id=?").run(id)
  db.prepare("UPDATE display_outbox SET state=CASE WHEN state='running' THEN 'running' ELSE 'idle' END WHERE activity_id=?").run(id)
  const running=Boolean(db.prepare("SELECT 1 FROM display_outbox WHERE activity_id=? AND state='running'").get(id))
  return {paused:true,draining:running,reservationRevision:reservation.reservation_revision}
 }
 if(kind==='display-release'){
  if(typeof d.expectedRevision!=='number')return domainError('INVALID_INPUT')
  if(reservation.released_at!==null)return {released:true,reservationRevision:reservation.reservation_revision}
  const result=releaseDestination(db,id,d.expectedRevision,now)
  db.prepare("UPDATE display_selection SET state='disabled' WHERE activity_id=?").run(id)
  db.prepare("UPDATE display_outbox SET state='idle' WHERE activity_id=? AND state<>'running'").run(id)
  return result
 }
 return domainError('INVALID_OPERATION')
}

export function displayStatus(db:Database.Database,id:string){
 const rules=classroomRules(db,id)!
 const box=db.prepare('SELECT desired_generation AS desiredGeneration,processed_generation AS processedGeneration,state FROM display_outbox WHERE activity_id=?').get(id) as {desiredGeneration:number;processedGeneration:number;state:string}|undefined
 const reservation=db.prepare('SELECT reservation_revision AS revision,released_at AS releasedAt FROM sheet_destination_reservation WHERE owner_activity_id=? ORDER BY enabled_at DESC LIMIT 1').get(id) as {revision:number;releasedAt:number|null}|undefined
 const op=db.prepare("SELECT e.operation_id AS operationId,e.status,e.display_generation AS generation FROM verified_export e WHERE e.activity_id=? AND e.purpose='display' ORDER BY e.fence DESC LIMIT 1").get(id) as {operationId:string;status:string;generation:number}|undefined
 const items=db.prepare(`SELECT q.question_no AS questionNo,s.desired_revision AS desiredRevision,s.last_verified_revision AS lastVerifiedRevision,COALESCE(s.state,'pending') AS syncState,COALESCE(s.provisional_marker,0) AS provisional FROM question q LEFT JOIN display_selection s ON s.activity_id=q.activity_id AND s.question_no=q.question_no
  WHERE q.activity_id=? AND q.target_row IS NOT NULL ORDER BY q.target_row,q.target_col`).all(id) as {questionNo:string;desiredRevision:number|null;lastVerifiedRevision:number|null;syncState:string;provisional:number}[]
 return {enabled:Boolean(rules.live_sheet_enabled),reservationRevision:reservation?.revision??null,released:reservation?reservation.releasedAt!==null:null,desiredGeneration:box?.desiredGeneration??0,processedGeneration:box?.processedGeneration??0,state:box?.state??'idle',operationId:op?.operationId??null,operationStatus:op?.status??null,
  items:items.map(i=>({questionNo:i.questionNo,desiredRevision:i.desiredRevision??0,lastVerifiedRevision:i.lastVerifiedRevision,syncState:i.syncState,provisional:i.provisional===1}))}
}
