import {assertDestinationAvailable,syncDestinationBlockers} from './destination-lock.ts';
import type Database from 'better-sqlite3';
import {createHash,randomUUID} from 'node:crypto';
import {resultsSnapshot} from '../activity/results-resolver.ts';
export type ExportCell={questionNo:string;cell:string;sheetId:number;row:number;col:number;baseline:string|number|boolean|null;previous:string|number|boolean|null;expected:string|number|boolean|null};
export type ExportPlan={operationId:string;fence:number;resultRevision:number;spreadsheetId:string;sheetTitle:string;sheetId:number;fingerprint:string;cells:ExportCell[];status:string;mutationIssued:number};
const bad=(code:string):never=>{throw Error('DOMAIN:'+code)};
export function exportState(db:Database.Database,kind:string,d:Record<string,unknown>):unknown{
 return db.transaction(()=>{
 const id=String(d.id),now=Number(d.time??Date.now());
 const a=db.prepare("SELECT * FROM activity WHERE id=? AND bonus_profile='extended'").get(id) as {owner_teacher_id:string;phase:string;export_lock:string|null;export_fence:number;result_revision:number;spreadsheet_id:string;sheet_title:string;sheet_id:number;import_fingerprint:string}|undefined;
 if(!a)bad('NOT_FOUND');
 if(d.teacherId!==a!.owner_teacher_id)bad('NOT_FOUND');
 const get=(op:string)=>db.prepare('SELECT * FROM verified_export WHERE operation_id=? AND activity_id=?').get(op,id) as {operation_id:string;fence:number;lease_expires_at:number;mutation_issued:number;status:string;result_revision:number;request_digest:string}|undefined;
 if(a!.export_lock){const lease=get(a!.export_lock);if(lease?.status==='pending'&&lease.lease_expires_at<=now){if(lease.mutation_issued)db.prepare("UPDATE verified_export SET status='unknown' WHERE operation_id=?").run(lease.operation_id);else{db.prepare("UPDATE verified_export SET status='failed' WHERE operation_id=?").run(lease.operation_id);db.prepare('UPDATE activity SET export_lock=NULL WHERE id=? AND export_lock=?').run(id,lease.operation_id);a!.export_lock=null}}}
 if(kind==='export-status')return a!.export_lock?get(a!.export_lock):null;
 if(kind==='export-claim'){
  if(a!.phase!=='results'||!a!.spreadsheet_id)bad('WRONG_PHASE');
  const classroom=db.prepare('SELECT live_sheet_enabled FROM activity_rules WHERE activity_id=?').get(id) as {live_sheet_enabled:number}|undefined;
  if(classroom?.live_sheet_enabled&&(db.prepare("SELECT 1 FROM display_selection WHERE activity_id=? AND state<>'disabled'").get(id)||db.prepare("SELECT 1 FROM display_outbox WHERE activity_id=? AND state IN ('waiting','running')").get(id)))bad('DISPLAY_NOT_DRAINED');
  const digest=createHash('sha256').update(JSON.stringify([d.expectedResultRevision])).digest('hex');
  const prior=db.prepare('SELECT operation_id,request_digest FROM verified_export WHERE activity_id=? AND request_id=?').get(id,String(d.requestId)) as {operation_id:string;request_digest:string}|undefined;
  if(prior){if(prior.request_digest!==digest)bad('IDEMPOTENCY_CONFLICT');return {replayed:true,status:get(prior.operation_id)!.status,operationId:prior.operation_id}}
  if(a!.export_lock){const old=get(a!.export_lock);bad(old?.status==='unknown'?'EXPORT_UNKNOWN':'EXPORT_IN_PROGRESS')}
  assertDestinationAvailable(db,id);
  if(a!.result_revision!==d.expectedResultRevision)bad('RESULT_REVISION_CONFLICT');
  const snapshot=resultsSnapshot(db,id,String(d.teacherId))!;
  const rows=db.prepare('SELECT question_no,target_row,target_col,sheet_id,baseline_cell FROM question WHERE activity_id=? AND sheet_id IS NOT NULL AND target_row IS NOT NULL AND target_col IS NOT NULL ORDER BY target_row,target_col').all(id) as {question_no:string;target_row:number;target_col:number;sheet_id:number;baseline_cell:string|null}[];
  if(!rows.length||rows.some(q=>q.sheet_id!==a!.sheet_id))bad('MAPPING_REQUIRED');
  const op=randomUUID(),fence=a!.export_fence+1;
  const cells=rows.map(q=>{
   const baseline=q.baseline_cell===null?null:JSON.parse(q.baseline_cell) as ExportCell['baseline'];
   const last=db.prepare("SELECT c.last_verified_json FROM verified_export_cell c JOIN verified_export e ON e.operation_id=c.operation_id WHERE e.activity_id=? AND e.status='success' AND c.question_no=? AND c.last_verified_json IS NOT NULL ORDER BY e.fence DESC LIMIT 1").get(id,q.question_no) as {last_verified_json:string}|undefined;
   return {questionNo:q.question_no,sheetId:q.sheet_id,row:q.target_row,col:q.target_col,baseline,previous:last?JSON.parse(last.last_verified_json):baseline,expected:snapshot.questions.find(s=>s.questionNo===q.question_no)?.winner?.answerText??baseline};
  });
  const targetDigest=createHash('sha256').update(JSON.stringify([1,cells])).digest('hex');
  db.prepare('INSERT INTO verified_export(operation_id,activity_id,fence,result_revision,target_digest,lease_expires_at,request_id,request_digest,created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(op,id,fence,a!.result_revision,targetDigest,now+60000,String(d.requestId),digest,now);
  for(const c of cells)db.prepare('INSERT INTO verified_export_cell(operation_id,question_no,sheet_id,target_row,target_col,baseline_json,before_json,expected_json) VALUES (?,?,?,?,?,?,?,?)').run(op,c.questionNo,c.sheetId,c.row,c.col,JSON.stringify(c.baseline),JSON.stringify(c.previous),JSON.stringify(c.expected));
  db.prepare('UPDATE activity SET export_lock=?,export_fence=? WHERE id=?').run(op,fence,id);syncDestinationBlockers(db);
  return {operationId:op,fence,resultRevision:a!.result_revision,spreadsheetId:a!.spreadsheet_id,sheetTitle:a!.sheet_title,sheetId:a!.sheet_id,fingerprint:a!.import_fingerprint,cells,status:'pending',mutationIssued:0};
 }
 const op=String(d.operationId),e=get(op);if(!e)bad('NOT_FOUND');
 // An obsolete callback may append audit only; it can never change a later operation.
 if(kind==='export-audit'){db.prepare('INSERT INTO export_audit(operation_id,event,created_at) VALUES (?,?,?)').run(op,String(d.event),now);return true}
 if(a!.export_lock!==op||e!.fence!==d.fence)bad('EXPORT_STALE');
 if(kind==='export-recovery-data')return {operationId:op,fence:e!.fence,resultRevision:e!.result_revision,spreadsheetId:a!.spreadsheet_id,sheetTitle:a!.sheet_title,sheetId:a!.sheet_id,fingerprint:a!.import_fingerprint,status:e!.status,mutationIssued:e!.mutation_issued,cells:db.prepare('SELECT question_no AS questionNo,sheet_id AS sheetId,target_row AS row,target_col AS col,baseline_json,before_json,expected_json FROM verified_export_cell WHERE operation_id=? ORDER BY target_row,target_col').all(op).map(raw=>{const c=raw as {questionNo:string;sheetId:number;row:number;col:number;baseline_json:string;before_json:string;expected_json:string};return {...c,baseline:JSON.parse(c.baseline_json),previous:JSON.parse(c.before_json),expected:JSON.parse(c.expected_json)}}),terminal:!db.prepare("SELECT 1 FROM export_audit WHERE operation_id=? AND event='unresolved-mutation'").get(op)};
 if(kind==='export-unknown'){db.prepare("UPDATE verified_export SET status='unknown' WHERE operation_id=?").run(op);syncDestinationBlockers(db);return true}
 if(kind==='export-finish'){
  const status=String(d.status);if(!['success','failed'].includes(status))bad('INVALID_STATUS');
  if(e!.status==='unknown'&&!d.recovery)bad('EXPORT_UNKNOWN');
  if(!d.recovery&&e!.lease_expires_at<=now)bad('EXPORT_STALE');
  if(status==='success')db.prepare('UPDATE verified_export_cell SET last_verified_json=expected_json WHERE operation_id=?').run(op);
  db.prepare('UPDATE verified_export SET status=? WHERE operation_id=?').run(status,op);db.prepare('UPDATE activity SET export_lock=NULL WHERE id=? AND export_lock=? AND export_fence=?').run(id,op,d.fence as number);syncDestinationBlockers(db);return true;
 }
 if(e!.status!=='pending'||e!.lease_expires_at<=now)bad('EXPORT_STALE');
 if(kind==='export-before'){
  if(e!.mutation_issued||!Array.isArray(d.values))bad('EXPORT_STALE');for(const raw of d.values as {questionNo:string;value:unknown}[]){if(raw.value!==null&&!['string','number','boolean'].includes(typeof raw.value))bad('INVALID_INPUT');const changed=db.prepare('UPDATE verified_export_cell SET before_json=? WHERE operation_id=? AND question_no=?').run(JSON.stringify(raw.value),op,raw.questionNo);if(changed.changes!==1)bad('INVALID_INPUT')}return true;
 }
 if(kind==='export-renew'){db.prepare('UPDATE verified_export SET lease_expires_at=? WHERE operation_id=?').run(now+60000,op);return true}
 if(kind==='export-issued'){db.prepare('UPDATE verified_export SET mutation_issued=1 WHERE operation_id=?').run(op);db.prepare("INSERT INTO export_audit(operation_id,event,created_at) VALUES (?,'unresolved-mutation',?)").run(op,now);return true}
 if(kind==='export-terminal'){db.prepare("DELETE FROM export_audit WHERE operation_id=? AND event='unresolved-mutation'").run(op);db.prepare("INSERT INTO export_audit(operation_id,event,created_at) VALUES (?,'remote-completed',?)").run(op,now);return true}
 bad('INVALID_OPERATION');
 }).immediate();
}
export function recoverExports(db:Database.Database){db.transaction(()=>{
 db.prepare("UPDATE verified_export SET status=CASE WHEN mutation_issued=1 THEN 'unknown' ELSE 'failed' END WHERE status='pending'").run();
 db.prepare("UPDATE activity SET export_lock=NULL WHERE export_lock IN (SELECT operation_id FROM verified_export WHERE status='failed')").run();
 syncDestinationBlockers(db);
 })();}
