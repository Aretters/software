import type Database from 'better-sqlite3'
import { classroomRules,domainError } from './rules.ts'
import { reconcileScores } from './score-components.ts'
import { publishedScores } from './teaching-snapshot.ts'
import { freezePriority } from './priority-snapshot.ts'
import { assertDestinationAvailable } from '../sheets/destination-lock.ts'

type Activity={phase:string;revision:number;result_revision:number;duration_seconds:number|null;deadline_at:number|null;owner_teacher_id:string}
type Unit={id:string;ordinal:number;status:string;revision:number}

export function lifecycleCommand(db:Database.Database,id:string,kind:string,data:Record<string,unknown>) {
  const a=db.prepare('SELECT * FROM activity WHERE id=?').get(id) as Activity,rules=classroomRules(db,id)!,time=Number(data.time??Date.now())
  const open=(unit:Unit)=>{
    const until=freezePriority(db,id,unit.id,time)
    db.prepare("UPDATE question_unit SET status='open',opened_at=?,priority_until=?,revision=revision+1 WHERE activity_id=? AND id=?").run(time,until,id,unit.id)
    db.prepare("UPDATE question_round SET status='open',opened_at=?,priority_until=?,revision=revision+1 WHERE activity_id=? AND unit_id=?").run(time,until,id,unit.id)
  }
  const close=(units:Unit[])=>{
    const before=JSON.stringify(publishedScores(db,id)),questions:string[]=[]
    let changed=0
    for(const unit of units){
      const children=db.prepare('SELECT question_no FROM unit_membership WHERE activity_id=? AND unit_id=? ORDER BY ordinal').all(id,unit.id) as {question_no:string}[]
      for(const q of children){
        questions.push(q.question_no)
        changed+=db.prepare(`UPDATE judgment SET status=(SELECT j.original_status FROM automatic_judgment j WHERE j.activity_id=judgment.activity_id AND j.group_id=judgment.group_id AND j.question_no=judgment.question_no),revision=revision+1 WHERE activity_id=? AND question_no=? AND revision=0 AND EXISTS(SELECT 1 FROM automatic_judgment j WHERE j.activity_id=judgment.activity_id AND j.group_id=judgment.group_id AND j.question_no=judgment.question_no)`).run(id,q.question_no).changes
      }
      db.prepare("UPDATE question_unit SET status='closed',closed_at=?,revision=revision+1 WHERE activity_id=? AND id=?").run(time,id,unit.id)
      db.prepare("UPDATE question_round SET status='closed',closed_at=?,revision=revision+1 WHERE activity_id=? AND unit_id=?").run(time,id,unit.id)
      db.prepare('INSERT INTO published_unit_state VALUES (?,?,1,?)').run(id,unit.id,time)
    }
    const resultRevision=a.result_revision+Number(changed>0)
    for(const questionNo of questions)reconcileScores(db,id,questionNo,resultRevision,String(data.requestId??`close:${id}:${time}`),'auto-publish',time)
    if(changed)db.prepare('UPDATE activity SET result_revision=? WHERE id=?').run(resultRevision,id)
    if(before!==JSON.stringify(publishedScores(db,id)))db.prepare('UPDATE activity_rules SET public_version=public_version+1 WHERE activity_id=?').run(id)
  }
  if(kind==='timer'){
    if(a.phase!=='prepare')return domainError('WRONG_PHASE')
    if(a.revision!==data.expectedRevision)return domainError('VERSION_CONFLICT')
    if(data.durationSeconds!==null&&(typeof data.durationSeconds!=='number'||!Number.isInteger(data.durationSeconds)||data.durationSeconds<1||data.durationSeconds>3600))return domainError('INVALID_TIMER')
    db.prepare('UPDATE activity SET duration_seconds=?,revision=revision+1 WHERE id=?').run(data.durationSeconds as number|null,id)
    return {durationSeconds:data.durationSeconds,revision:a.revision+1}
  }
  if(kind==='start'){
    if(a.phase!=='prepare')return false
    if(rules.live_sheet_enabled){
      // Display is opted in before start; the reservation taken during rules preflight must still be ours and unblocked.
      const target=assertDestinationAvailable(db,id)
      if(!db.prepare('SELECT 1 FROM sheet_destination_reservation WHERE spreadsheet_id=? AND sheet_id=? AND owner_activity_id=? AND released_at IS NULL').get(target.spreadsheetId,target.sheetId,id))return domainError('DESTINATION_IN_USE')
      if(!db.prepare('SELECT 1 FROM question WHERE activity_id=? AND sheet_id=? AND target_row IS NOT NULL').get(id,target.sheetId))return domainError('MAPPING_REQUIRED')
    }
    const questions=db.prepare('SELECT q.question_no,d.ordinal,d.kind,m.unit_id FROM question q LEFT JOIN question_definition d USING(activity_id,question_no) LEFT JOIN unit_membership m USING(activity_id,question_no) WHERE q.activity_id=? ORDER BY d.ordinal').all(id) as {question_no:string;ordinal:number|null;kind:string;unit_id:string|null}[]
    if(!questions.length||questions.length>500||questions.some(q=>q.ordinal===null||q.unit_id===null))return domainError('INVALID_QUESTION')
    for(const q of questions){
      if(q.kind==='single-choice'){
        const count=db.prepare('SELECT COUNT(*) AS n FROM question_option WHERE activity_id=? AND question_no=?').get(id,q.question_no) as {n:number}
        if(count.n<2||count.n>8||!db.prepare('SELECT 1 FROM question_key WHERE activity_id=? AND question_no=?').get(id,q.question_no))return domainError('INVALID_OPTIONS')
      }
      db.prepare('INSERT INTO question_round(activity_id,question_no,ordinal,unit_id) VALUES (?,?,?,?)').run(id,q.question_no,q.ordinal,q.unit_id)
    }
    if(rules.priority_policy==='previous-final'){
      const source=db.prepare('SELECT result_revision,phase,owner_teacher_id FROM activity WHERE id=?').get(rules.previous_activity_id!) as {result_revision:number;phase:string;owner_teacher_id:string}|undefined
      const mappings=db.prepare('SELECT source_result_revision FROM previous_group_mapping WHERE activity_id=?').all(id) as {source_result_revision:number}[]
      if(!source||source.phase!=='results'||source.owner_teacher_id!==a.owner_teacher_id||!mappings.length||mappings.some(m=>m.source_result_revision!==source.result_revision)||db.prepare("SELECT 1 FROM judgment WHERE activity_id=? AND status='pending'").get(rules.previous_activity_id!))return domainError('VERSION_CONFLICT')
    }
    db.prepare("UPDATE activity SET phase='answer',opened_at=?,deadline_at=CASE WHEN duration_seconds IS NULL THEN NULL ELSE ?+duration_seconds*1000 END,revision=revision+1 WHERE id=?").run(time,time,id)
    db.prepare('UPDATE activity_rules SET frozen_at=? WHERE activity_id=?').run(time,id)
    db.prepare('UPDATE question_definition SET locked_at=? WHERE activity_id=?').run(time,id)
    if(rules.opening_mode==='all')for(const unit of db.prepare('SELECT id,ordinal,status,revision FROM question_unit WHERE activity_id=? ORDER BY ordinal').all(id) as Unit[])open(unit)
    return true
  }
  if(kind==='end'||kind==='expire'){
    if(a.phase!=='answer'||kind==='expire'&&(a.deadline_at===null||time<a.deadline_at))return false
    close(db.prepare("SELECT id,ordinal,status,revision FROM question_unit WHERE activity_id=? AND status='open' ORDER BY ordinal").all(id) as Unit[])
    db.prepare("UPDATE activity SET phase='results',closed_at=?,end_seq=next_receipt_seq-1,revision=revision+1 WHERE id=?").run(time,id)
    return true
  }
  if(a.phase!=='answer')return domainError('WRONG_PHASE')
  if(a.deadline_at!==null&&time>=a.deadline_at)return domainError('DEADLINE_REACHED')
  const unit=db.prepare('SELECT id,ordinal,status,revision FROM question_unit WHERE activity_id=? AND id=?').get(id,String(data.unitId)) as Unit|undefined
  if(!unit)return domainError('NOT_FOUND')
  if(unit.revision!==data.expectedRevision)return domainError('VERSION_CONFLICT')
  if(kind==='unit-open'){
    if(rules.opening_mode==='all'||unit.status!=='pending'||db.prepare("SELECT 1 FROM question_unit WHERE activity_id=? AND ordinal<? AND status<>'closed'").get(id,unit.ordinal))return domainError('ROUND_ORDER')
    open(unit)
  }else if(kind==='unit-close'){
    if(unit.status!=='open')return domainError('ROUND_CLOSED')
    close([unit])
  }else return domainError('CLASSROOM_NOT_READY')
  db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
  return db.prepare('SELECT * FROM question_unit WHERE activity_id=? AND id=?').get(id,unit.id)
}
