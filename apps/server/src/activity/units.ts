import type Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {uuid,record} from '../auth/validation.ts';
const bad=(code:string):never=>{throw Error('DOMAIN:'+code)};
type Unit={id:string;ordinal:number;kind:string;status:string;revision:number;opened_at:number|null;priority_until:number|null};
type Answer={questionNo:string;answerText:string;wager:number};
export function initializeUnits(db:Database.Database,id:string){
 const questions=db.prepare('SELECT question_no,main_no,sub_no FROM question WHERE activity_id=? ORDER BY target_row,target_col').all(id) as {question_no:string;main_no:string;sub_no:string|null}[];
 if(!questions.length||questions.length>500)bad('INVALID_QUESTION');
 const grouped=new Map<string,typeof questions>();for(const q of questions){const rows=grouped.get(q.main_no)??[];rows.push(q);grouped.set(q.main_no,rows)}
 let ordinal=0;for(const [main,children] of grouped){if(children.length>20)bad('UNIT_TOO_LARGE');db.prepare('INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES (?,?,?,?,?)').run(id,main,children.length>1?'group':'single',main,ordinal++);for(const [index,q] of children.entries()){db.prepare('INSERT INTO unit_membership VALUES (?,?,?,?)').run(id,main,q.question_no,index);db.prepare('INSERT INTO question_round(activity_id,question_no,ordinal,unit_id) VALUES (?,?,?,?)').run(id,q.question_no,questions.indexOf(q),main)}}
}
export function bonusOperation(db:Database.Database,kind:string,data:Record<string,unknown>):unknown {
 return db.transaction(()=>{
 const id=String(data.id??''),time=Number(data.time??Date.now());
 const a=db.prepare("SELECT phase,next_receipt_seq,deadline_at FROM activity WHERE id=? AND bonus_profile='extended'").get(id) as {phase:string;next_receipt_seq:number;deadline_at:number|null}|undefined;
 if(!a)bad('NOT_FOUND');
 if(data.studentActor && !db.prepare("SELECT 1 FROM session WHERE token_hash=? AND role='student' AND activity_id=? AND group_id=? AND expires_at>?").get(String(data.studentActor),id,String(data.group),Date.now()))bad('JOIN_REQUIRED');
 if(kind==='timer'){
  if(!uuid(data.requestId)||(data.durationSeconds!==null&&(typeof data.durationSeconds!=='number'||!Number.isInteger(data.durationSeconds)||data.durationSeconds<1||data.durationSeconds>3600)))bad('INVALID_TIMER');
  const digest=createHash('sha256').update(JSON.stringify([kind,data.durationSeconds,data.expectedRevision])).digest('hex');
  const prior=db.prepare('SELECT digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?').get(id,String(data.requestId)) as {digest:string;response:string}|undefined;
  if(prior){if(prior.digest!==digest)bad('REQUEST_CONFLICT');return JSON.parse(prior.response)}
  if(a!.phase!=='prepare')bad('WRONG_PHASE');const current=db.prepare('SELECT revision FROM activity WHERE id=?').get(id) as {revision:number};if(current.revision!==data.expectedRevision)bad('VERSION_CONFLICT');
  db.prepare('UPDATE activity SET duration_seconds=?,revision=revision+1 WHERE id=?').run(data.durationSeconds as number|null,id);const result={durationSeconds:data.durationSeconds,activityRevision:current.revision+1};db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,String(data.requestId),kind,digest,JSON.stringify(result));return result;
 }
 const getUnit=()=>db.prepare('SELECT * FROM question_unit WHERE activity_id=? AND id=?').get(id,String(data.unitId??'')) as Unit|undefined;
 const close=(u:Unit)=>{if(u.status!=='open')return;const children=db.prepare('SELECT question_no FROM unit_membership WHERE activity_id=? AND unit_id=? ORDER BY ordinal').all(id,u.id) as {question_no:string}[];for(const q of children){const first=db.prepare('SELECT group_id FROM submission WHERE activity_id=? AND question_no=? ORDER BY receipt_seq LIMIT 1').get(id,q.question_no) as {group_id:string}|undefined;db.prepare('UPDATE priority_state SET miss_streak=CASE WHEN group_id=? THEN 0 ELSE miss_streak+1 END WHERE activity_id=?').run(first?.group_id??null,id)}db.prepare("UPDATE question_round SET status='closed',closed_at=?,revision=revision+1 WHERE activity_id=? AND unit_id=? AND status='open'").run(time,id,u.id);db.prepare("UPDATE question_unit SET status='closed',closed_at=?,revision=revision+1 WHERE activity_id=? AND id=?").run(time,id,u.id)};
 if(kind==='start'){if(a!.phase!=='prepare'||!db.prepare('SELECT 1 FROM question WHERE activity_id=?').get(id))return false;initializeUnits(db,id);db.prepare('INSERT INTO priority_state(activity_id,group_id) SELECT activity_id,id FROM activity_group WHERE activity_id=?').run(id);db.prepare("UPDATE activity SET phase='answer',opened_at=?,deadline_at=CASE WHEN duration_seconds IS NULL THEN NULL ELSE ?+duration_seconds*1000 END,revision=revision+1 WHERE id=?").run(time,time,id);return true}
 if(kind==='end'||kind==='expire'){if(a!.phase!=='answer')return false;if(kind==='expire'&&(a!.deadline_at===null||time<a!.deadline_at))return false;const u=db.prepare("SELECT * FROM question_unit WHERE activity_id=? AND status='open'").get(id) as Unit|undefined;if(u)close(u);db.prepare("UPDATE activity SET phase='results',closed_at=?,end_seq=next_receipt_seq-1,revision=revision+1 WHERE id=?").run(time,id);return true}
 if(!uuid(data.requestId))bad('INVALID_REQUEST');
 if(kind==='batch-submit'){
  const group=String(data.group??'');if(!db.prepare('SELECT 1 FROM activity_group WHERE activity_id=? AND id=?').get(id,group))bad('FORBIDDEN');
  if(!Array.isArray(data.answers)||data.answers.length<1||data.answers.length>20)bad('INVALID_BATCH');
  const answers:Answer[]=(data.answers as unknown[]).map((raw:unknown)=>{const b=record(raw,['questionNo','answerText','wager']);if(!b||typeof b.questionNo!=='string'||typeof b.answerText!=='string'||!b.answerText.trim()||Array.from(b.answerText.trim()).length>512||b.answerText.includes('\0')||typeof b.wager!=='number'||!Number.isInteger(b.wager)||b.wager<0||b.wager>3)bad('INVALID_BATCH');return {questionNo:b!.questionNo as string,answerText:(b!.answerText as string).trim(),wager:b!.wager as number}});
  if(new Set(answers.map(x=>x.questionNo)).size!==answers.length)bad('INVALID_BATCH');
  // Membership ordinal is stable after preparation; unknown members fail before mutation.
  const members=db.prepare('SELECT question_no FROM unit_membership WHERE activity_id=? AND unit_id=? ORDER BY ordinal').all(id,String(data.unitId??'')) as {question_no:string}[];
  const ordered=members.map(q=>answers.find(x=>x.questionNo===q.question_no));
  const canonical=ordered.every(Boolean)&&ordered.length===answers.length?ordered:answers.sort((x,y)=>x.questionNo<y.questionNo?-1:1);
  const digest=createHash('sha256').update(JSON.stringify({digestVersion:1,operation:'batch-submit',activityId:id,groupId:group,unitId:data.unitId,answers:canonical})).digest('hex');
  const prior=db.prepare('SELECT payload_digest,response FROM batch_receipt WHERE activity_id=? AND group_id=? AND request_id=?').get(id,group,data.requestId as string) as {payload_digest:string;response:string}|undefined;
  if(prior){if(prior.payload_digest!==digest)bad('IDEMPOTENCY_CONFLICT');return JSON.parse(prior.response)}
  if(!members.length||members.length!==answers.length||ordered.some(x=>!x))bad('INVALID_BATCH');
  if(db.prepare('SELECT 1 FROM batch_receipt WHERE activity_id=? AND group_id=? AND unit_id=?').get(id,group,String(data.unitId)))bad('UNIT_ALREADY_SUBMITTED');
  const u=getUnit();if(a!.phase!=='answer'||!u||u.status!=='open'||time<u.opened_at!)bad('WRONG_PHASE');if(a!.deadline_at!==null&&time>=a!.deadline_at)bad('DEADLINE_REACHED');
  if(time<u!.priority_until!){const eligible=db.prepare('SELECT eligible FROM round_eligibility WHERE activity_id=? AND question_no=? AND group_id=?').get(id,members[0].question_no,group) as {eligible:number}|undefined;if(!eligible?.eligible)bad('PRIORITY_WAIT')}
  for(const [index,s] of (ordered as Answer[]).entries()){db.prepare('INSERT INTO submission(activity_id,group_id,question_no,answer_text,received_at,receipt_seq,wager) VALUES (?,?,?,?,?,?,?)').run(id,group,s.questionNo,s.answerText,time,a!.next_receipt_seq+index,s.wager);db.prepare('INSERT INTO judgment(activity_id,group_id,question_no) VALUES (?,?,?)').run(id,group,s.questionNo)}
  const response={accepted:true,unitId:data.unitId,questionNos:members.map(q=>q.question_no),receivedAt:time};
  db.prepare('INSERT INTO batch_receipt VALUES (?,?,?,?,?,?,?,?)').run(id,group,data.requestId as string,String(data.unitId),digest,JSON.stringify(response),time,a!.next_receipt_seq);db.prepare('UPDATE activity SET next_receipt_seq=next_receipt_seq+?,revision=revision+1 WHERE id=?').run(members.length,id);return response;
 }
 if(!['unit-open','unit-close'].includes(kind))bad('INVALID_OPERATION');
 const digest=createHash('sha256').update(JSON.stringify([kind,data.unitId,data.expectedRevision])).digest('hex');
 const prior=db.prepare('SELECT digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?').get(id,data.requestId as string) as {digest:string;response:string}|undefined;if(prior){if(prior.digest!==digest)bad('REQUEST_CONFLICT');return JSON.parse(prior.response)}
 const u=getUnit();if(!u)bad('NOT_FOUND');if(a!.phase!=='answer')bad('WRONG_PHASE');if(a!.deadline_at!==null&&time>=a!.deadline_at)bad('DEADLINE_REACHED');if(u!.revision!==data.expectedRevision)bad('VERSION_CONFLICT');
 if(kind==='unit-open'){
  if(u!.status!=='pending'||db.prepare("SELECT 1 FROM question_unit WHERE activity_id=? AND ordinal<? AND status<>'closed'").get(id,u!.ordinal))bad('ROUND_ORDER');
  const eligible=db.prepare('SELECT group_id FROM priority_state WHERE activity_id=? AND miss_streak>=3').all(id) as {group_id:string}[],until=time+(eligible.length?3000:0);
  db.prepare("UPDATE question_unit SET status='open',opened_at=?,priority_until=?,revision=revision+1 WHERE activity_id=? AND id=?").run(time,until,id,u!.id);
  db.prepare('INSERT INTO round_eligibility SELECT m.activity_id,m.question_no,p.group_id,CASE WHEN p.miss_streak>=3 THEN 1 ELSE 0 END FROM unit_membership m JOIN priority_state p ON p.activity_id=m.activity_id WHERE m.activity_id=? AND m.unit_id=?').run(id,u!.id);
  db.prepare("UPDATE question_round SET status='open',opened_at=?,priority_until=?,revision=revision+1 WHERE activity_id=? AND unit_id=?").run(time,until,id,u!.id);
  db.prepare('UPDATE priority_state SET miss_streak=0 WHERE activity_id=? AND miss_streak>=3').run(id);
 }else{if(u!.status!=='open')bad('ROUND_CLOSED');close(u!)}
 db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id);const response=getUnit();db.prepare('INSERT INTO operation_receipt VALUES (?,?,?,?,?)').run(id,data.requestId as string,kind,digest,JSON.stringify(response));return response;
 }).immediate();
}

