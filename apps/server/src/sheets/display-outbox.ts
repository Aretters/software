import type Database from 'better-sqlite3'
import {syncDestinationBlockers} from './destination-lock.ts'

type Selection={source_group_id:string|null;desired_value_json:string;provisional_marker:number;desired_revision:number;state:string}
type Mapped={question_no:string;baseline_cell:string|null;status:string|null}

/** Synchronous writer work only. No network, credentials, or waiting for external I/O. */
export function refreshDisplay(db:Database.Database,id:string,now=Date.now()){
 const activity=db.prepare(`SELECT a.spreadsheet_id,a.sheet_id,a.result_revision,r.sync_after_close,r.rules_edition FROM activity a JOIN activity_rules r ON r.activity_id=a.id WHERE a.id=? AND r.live_sheet_enabled=1 AND a.phase IN ('answer','results')`).get(id) as {spreadsheet_id:string|null;sheet_id:number|null;result_revision:number;sync_after_close:number;rules_edition:number}|undefined
 if(!activity?.spreadsheet_id||activity.sheet_id===null)return false
 const {spreadsheet_id:spreadsheet,sheet_id:sheet}=activity
 const rows=db.prepare(`SELECT q.question_no,q.baseline_cell,r.status FROM question q LEFT JOIN question_round r USING(activity_id,question_no) WHERE q.activity_id=? AND q.sheet_id=? AND q.target_row IS NOT NULL AND q.target_col IS NOT NULL ORDER BY q.target_row,q.target_col`).all(id,sheet) as Mapped[]
 let changed=false
 for(const q of rows){
  // 007 after-close sync: open or unopened questions are left untouched until they close.
  if(activity.sync_after_close&&q.status!=='closed')continue
  // Edition 2 (OpenSpec parity, their f336010): a question group is written from one complete submission. Any member judged
  // incorrect drops that whole submission; the next complete submission in receipt order with no incorrect member replaces
  // every member (pending still qualifies). Edition 1 keeps the per-question candidate.
  const candidate=(activity.rules_edition===2?db.prepare(`SELECT s.group_id,s.answer_text,j.status,g.display_name FROM submission s JOIN activity_group g ON g.activity_id=s.activity_id AND g.id=s.group_id LEFT JOIN judgment j USING(activity_id,group_id,question_no)
   WHERE s.activity_id=? AND s.question_no=? AND s.group_id=(SELECT u.group_id FROM submission u JOIN unit_membership um ON um.activity_id=u.activity_id AND um.question_no=u.question_no LEFT JOIN judgment uj ON uj.activity_id=u.activity_id AND uj.group_id=u.group_id AND uj.question_no=u.question_no
    WHERE u.activity_id=s.activity_id AND um.unit_id=(SELECT unit_id FROM unit_membership WHERE activity_id=s.activity_id AND question_no=s.question_no)
    GROUP BY u.group_id HAVING ?<>'closed' OR SUM(COALESCE(uj.status,'pending')='incorrect')=0 ORDER BY MIN(u.receipt_seq) LIMIT 1)`):db.prepare(`SELECT s.group_id,s.answer_text,j.status,g.display_name FROM submission s JOIN activity_group g ON g.activity_id=s.activity_id AND g.id=s.group_id LEFT JOIN judgment j USING(activity_id,group_id,question_no) WHERE s.activity_id=? AND s.question_no=? AND (?<>'closed' OR COALESCE(j.status,'pending')<>'incorrect') ORDER BY s.receipt_seq LIMIT 1`)).get(id,q.question_no,q.status??'pending') as {group_id:string;answer_text:string;status:string|null;display_name:string}|undefined
  const teacherAnswer=activity.sync_after_close?db.prepare('SELECT reference_answer FROM question_definition WHERE activity_id=? AND question_no=? AND sheet_use_reference=1 AND reference_answer IS NOT NULL').get(id,q.question_no) as {reference_answer:string}|undefined:undefined
  const marker=activity.sync_after_close?0:Number(Boolean(candidate&&(q.status!=='closed'||candidate.status!=='correct')))
  const value=teacherAnswer?JSON.stringify(teacherAnswer.reference_answer+'（老師答案）'):candidate?JSON.stringify(activity.sync_after_close?candidate.answer_text+'（'+candidate.display_name+'）':marker?'[待確認] '+candidate.answer_text:candidate.answer_text):q.baseline_cell??'null'
  const source=teacherAnswer?null:candidate?.group_id??null
  const previous=db.prepare('SELECT * FROM display_selection WHERE activity_id=? AND question_no=?').get(id,q.question_no) as Selection|undefined
  if(previous&&previous.source_group_id===source&&previous.desired_value_json===value&&previous.provisional_marker===marker)continue
  changed=true
  db.prepare(`INSERT INTO display_selection(activity_id,question_no,source_group_id,desired_value_json,desired_revision,formal_result_revision,provisional_marker,state) VALUES (?,?,?,?,1,?,?,'pending')
   ON CONFLICT(activity_id,question_no) DO UPDATE SET source_group_id=excluded.source_group_id,desired_value_json=excluded.desired_value_json,desired_revision=display_selection.desired_revision+1,formal_result_revision=excluded.formal_result_revision,provisional_marker=excluded.provisional_marker,state=CASE WHEN display_selection.state='disabled' THEN 'disabled' ELSE 'pending' END`).run(id,q.question_no,source,value,activity.result_revision,marker)
 }
 if(changed)db.prepare(`INSERT INTO display_outbox(activity_id,spreadsheet_id,sheet_id,desired_generation,next_attempt_at,state) VALUES (?,?,?,1,?,'blocked') ON CONFLICT(activity_id,spreadsheet_id,sheet_id) DO UPDATE SET desired_generation=display_outbox.desired_generation+1,next_attempt_at=CASE WHEN display_outbox.state='idle' THEN excluded.next_attempt_at ELSE display_outbox.next_attempt_at END`).run(id,spreadsheet,sheet,now+500)
 scheduleDisplay(db,id,now)
 return changed
}

/** Durable coalescing; a full queue does not lose the latest desired state. An idle outbox always waits ≥500 ms to merge bursts. */
export function scheduleDisplay(db:Database.Database,id:string,now=Date.now()){
 const box=db.prepare('SELECT * FROM display_outbox WHERE activity_id=?').get(id) as {spreadsheet_id:string;sheet_id:number;state:string;desired_generation:number;processed_generation:number}|undefined
 if(!box||box.state==='running')return
 syncDestinationBlockers(db)
 if(db.prepare('SELECT 1 FROM sheet_destination_blocker WHERE spreadsheet_id=? AND sheet_id=?').get(box.spreadsheet_id,box.sheet_id)){
  db.prepare("UPDATE display_selection SET state='blocked-unknown' WHERE activity_id=? AND state<>'disabled'").run(id)
  db.prepare("UPDATE display_outbox SET state='blocked' WHERE activity_id=?").run(id);return
 }
 if(!db.prepare("SELECT 1 FROM display_selection WHERE activity_id=? AND state NOT IN ('synced','disabled')").get(id)){
  db.prepare("UPDATE display_outbox SET state='idle' WHERE activity_id=?").run(id);return
 }
 const waiting=db.prepare("SELECT COUNT(DISTINCT activity_id) AS n FROM display_outbox WHERE state='waiting'").get() as {n:number}
 if(box.state!=='waiting'&&waiting.n>=32){db.prepare("UPDATE display_selection SET state='blocked-capacity' WHERE activity_id=? AND state NOT IN ('synced','disabled')").run(id);db.prepare("UPDATE display_outbox SET state='blocked' WHERE activity_id=?").run(id);return}
 db.prepare("UPDATE display_selection SET state='pending' WHERE activity_id=? AND state IN ('blocked-capacity','blocked-unknown')").run(id)
 db.prepare("UPDATE display_outbox SET state='waiting',next_attempt_at=CASE WHEN next_attempt_at=0 THEN ? ELSE next_attempt_at END WHERE activity_id=?").run(now+500,id)
}
