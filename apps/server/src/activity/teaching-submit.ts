import type Database from 'better-sqlite3'
import { uuid,record } from '../auth/validation.ts'
import { canonicalDigest } from '../http/teaching-routes.ts'
import { domainError,studentProof } from './rules.ts'

export function classroomSubmit(db:Database.Database,id:string,data:Record<string,unknown>) {
  const group=String(data.group??''),time=Number(data.time??Date.now())
  studentProof(db,id,group,data.studentActor)
  if(!uuid(data.requestId)||typeof data.unitId!=='string'||!Array.isArray(data.answers)||data.answers.length<1||data.answers.length>20)return domainError('INVALID_BATCH')
  const members=db.prepare('SELECT m.question_no,d.kind,d.definition_revision,k.correct_option_id FROM unit_membership m JOIN question_definition d USING(activity_id,question_no) LEFT JOIN question_key k USING(activity_id,question_no) WHERE m.activity_id=? AND m.unit_id=? ORDER BY m.ordinal').all(id,data.unitId) as {question_no:string;kind:string;definition_revision:number;correct_option_id:string|null}[]
  const answers=data.answers.map(raw=>{
    const row=record(raw,['questionNo','answerText','optionId','wager'])
    if(!row||typeof row.questionNo!=='string'||typeof row.wager!=='number'||!Number.isInteger(row.wager)||row.wager<0||row.wager>3)return domainError('INVALID_BATCH')
    const question=members.find(q=>q.question_no===row.questionNo)
    if(!question)return domainError('INVALID_BATCH')
    if(question.kind==='single-choice'){
      if(typeof row.optionId!=='string'||row.answerText!==undefined)return domainError('INVALID_BATCH')
      const option=db.prepare('SELECT text FROM question_option WHERE activity_id=? AND question_no=? AND option_id=?').get(id,row.questionNo,row.optionId) as {text:string}|undefined
      if(!option)return domainError('INVALID_BATCH')
      return {questionNo:row.questionNo,answerText:option.text,optionId:row.optionId,wager:row.wager}
    }
    if(row.optionId!==undefined||typeof row.answerText!=='string'||!row.answerText.trim()||row.answerText.includes('\0')||Array.from(row.answerText.trim()).length>512)return domainError('INVALID_BATCH')
    return {questionNo:row.questionNo,answerText:row.answerText.trim(),wager:row.wager,optionId:undefined}
  })
  if(answers.length!==members.length||new Set(answers.map(a=>a.questionNo)).size!==members.length)return domainError('INVALID_BATCH')
  const ordered=members.map(q=>answers.find(a=>a.questionNo===q.question_no)!)
  const digest=canonicalDigest({operation:'classroom-submit',id,group,unitId:data.unitId,answers:ordered})
  const prior=db.prepare('SELECT payload_digest,response FROM batch_receipt WHERE activity_id=? AND group_id=? AND request_id=?').get(id,group,data.requestId) as {payload_digest:string;response:string}|undefined
  if(prior){if(prior.payload_digest!==digest)return domainError('REQUEST_CONFLICT');return JSON.parse(prior.response)}
  const activity=db.prepare('SELECT phase,deadline_at,next_receipt_seq FROM activity WHERE id=?').get(id) as {phase:string;deadline_at:number|null;next_receipt_seq:number}
  const unit=db.prepare('SELECT status,opened_at,priority_until FROM question_unit WHERE activity_id=? AND id=?').get(id,data.unitId) as {status:string;opened_at:number;priority_until:number}|undefined
  if(activity.phase!=='answer'||!unit||unit.status!=='open'||time<unit.opened_at)return domainError('WRONG_PHASE')
  if(activity.deadline_at!==null&&time>=activity.deadline_at)return domainError('DEADLINE_REACHED')
  if(db.prepare('SELECT 1 FROM batch_receipt WHERE activity_id=? AND group_id=? AND unit_id=?').get(id,group,data.unitId))return domainError('UNIT_ALREADY_SUBMITTED')
  if(time<unit.priority_until&&!db.prepare('SELECT 1 FROM unit_priority_group WHERE activity_id=? AND unit_id=? AND group_id=?').get(id,data.unitId,group))return domainError('PRIORITY_WAIT')
  for(const [index,answer] of ordered.entries()){
    db.prepare('INSERT INTO submission(activity_id,group_id,question_no,answer_text,received_at,receipt_seq,wager) VALUES (?,?,?,?,?,?,?)').run(id,group,answer.questionNo,answer.answerText,time,activity.next_receipt_seq+index,answer.wager)
    db.prepare('INSERT INTO judgment(activity_id,group_id,question_no) VALUES (?,?,?)').run(id,group,answer.questionNo)
    db.prepare("INSERT INTO score_component_state(activity_id,group_id,question_no,provisional_reason) VALUES (?,?,?,'unjudged')").run(id,group,answer.questionNo)
    if(answer.optionId){
      const question=members[index]
      db.prepare('INSERT INTO submission_choice VALUES (?,?,?,?)').run(id,group,answer.questionNo,answer.optionId)
      db.prepare('INSERT INTO automatic_judgment VALUES (?,?,?,?,?,?)').run(id,group,answer.questionNo,question.definition_revision,answer.optionId===question.correct_option_id?'correct':'incorrect',time)
    }
  }
  const response={accepted:true,unitId:data.unitId,questionNos:members.map(q=>q.question_no),receivedAt:time}
  db.prepare('INSERT INTO batch_receipt VALUES (?,?,?,?,?,?,?,?)').run(id,group,data.requestId,data.unitId,digest,JSON.stringify(response),time,activity.next_receipt_seq)
  db.prepare('UPDATE activity SET next_receipt_seq=next_receipt_seq+?,revision=revision+1 WHERE id=?').run(ordered.length,id)
  return response
}
