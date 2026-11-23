import type Database from 'better-sqlite3'
import { record } from '../auth/validation.ts'
import { domainError } from '../activity/rules.ts'

function boundedText(value: unknown, max: number, required: boolean) {
  if(!required&&(value===null||value===undefined))return null
  if(typeof value!=='string'||value.includes('\0')||Array.from(value.trim()).length>max||(required&&!value.trim()))return domainError('INVALID_QUESTION')
  return value.trim()
}

export function questionCommand(db:Database.Database,id:string,kind:string,data:Record<string,unknown>) {
  const questionNo=String(data.questionNo??''),match=/^([1-9]\d*)(?:（([1-9]\d*)）)?$/.exec(questionNo)
  if(!match)return domainError('INVALID_QUESTION')
  const activity=db.prepare('SELECT phase,revision FROM activity WHERE id=?').get(id) as {phase:string;revision:number}
  const old=db.prepare('SELECT definition_revision,ordinal,reference_answer FROM question_definition WHERE activity_id=? AND question_no=?').get(id,questionNo) as {definition_revision:number;ordinal:number;reference_answer:string|null}|undefined
  if(kind==='question-reference'){
    const round=db.prepare('SELECT status FROM question_round WHERE activity_id=? AND question_no=?').get(id,questionNo) as {status:string}|undefined
    if(!old||round?.status!=='closed')return domainError('ROUND_CLOSED')
    if(old.definition_revision!==data.expectedRevision)return domainError('VERSION_CONFLICT')
    const reference=boundedText(data.referenceAnswer,2000,false)
    if(old.reference_answer===reference)return {questionNo,revision:old.definition_revision}
    db.prepare('UPDATE question_definition SET reference_answer=?,definition_revision=definition_revision+1 WHERE activity_id=? AND question_no=?').run(reference,id,questionNo)
    db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
    if(activity.phase==='results')db.prepare('UPDATE activity_rules SET public_version=public_version+1 WHERE activity_id=?').run(id)
    return {questionNo,revision:old.definition_revision+1}
  }
  if(activity.phase!=='prepare')return domainError('WRONG_PHASE')
  if((old?.definition_revision??activity.revision)!==data.expectedRevision)return domainError('VERSION_CONFLICT')
  if(kind==='question-create'&&old)return domainError('QUESTION_EXISTS')
  const content=boundedText(data.content,2000,true),reference=boundedText(data.referenceAnswer,2000,false)
  if(!['short','single-choice'].includes(String(data.kind))||typeof data.ordinal!=='number'||!Number.isSafeInteger(data.ordinal)||data.ordinal<0||data.unitId!==match[1])return domainError('INVALID_QUESTION')
  const options:{optionId:string;text:string}[]=[]
  if(data.kind==='single-choice'){
    if(!Array.isArray(data.options)||data.options.length<2||data.options.length>8)return domainError('INVALID_OPTIONS')
    for(const item of data.options){const o=record(item,['optionId','text']);if(!o||typeof o.optionId!=='string'||!/^[\w-]{1,64}$/.test(o.optionId))return domainError('INVALID_OPTIONS');if(typeof o.text!=='string'||!o.text.trim()||o.text.includes('\0')||Array.from(o.text.trim()).length>200)return domainError('INVALID_OPTIONS');options.push({optionId:o.optionId,text:o.text.trim()})}
    if(new Set(options.map(o=>o.optionId)).size!==options.length||new Set(options.map(o=>o.text)).size!==options.length||!options.some(o=>o.optionId===data.correctOptionId))return domainError('INVALID_OPTIONS')
  }else if(data.correctOptionId!==undefined||(data.options!==undefined&&(!Array.isArray(data.options)||data.options.length)))return domainError('INVALID_OPTIONS')
  const canonical=db.prepare('SELECT 1 FROM question WHERE activity_id=? AND question_no=?').get(id,questionNo)
  if(!canonical){const count=db.prepare('SELECT COUNT(*) AS n FROM question WHERE activity_id=?').get(id) as {n:number};if(count.n>=500)return domainError('QUESTION_LIMIT');db.prepare('INSERT INTO question VALUES (?,?,?,?,NULL,NULL,NULL,NULL)').run(id,questionNo,match[1],match[2]??null)}
  const unit=db.prepare('SELECT kind FROM question_unit WHERE activity_id=? AND id=?').get(id,match[1]) as {kind:string}|undefined
  const unitKind=match[2]?'group':'single'
  if(unit&&unit.kind!==unitKind)return domainError('INVALID_UNIT')
  if(!unit)db.prepare('INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES (?,?,?,?,?)').run(id,match[1],unitKind,match[1],data.ordinal)
  const member=db.prepare('SELECT 1 FROM unit_membership WHERE activity_id=? AND question_no=?').get(id,questionNo)
  if(!member){const count=db.prepare('SELECT COUNT(*) AS n FROM unit_membership WHERE activity_id=? AND unit_id=?').get(id,match[1]) as {n:number};if(count.n>=20)return domainError('UNIT_LIMIT');db.prepare('INSERT INTO unit_membership VALUES (?,?,?,?)').run(id,match[1],questionNo,count.n)}
  const revision=(old?.definition_revision??-1)+1
  db.prepare(`INSERT INTO question_definition(activity_id,question_no,ordinal,content,kind,reference_answer,definition_revision) VALUES (?,?,?,?,?,?,?) ON CONFLICT(activity_id,question_no) DO UPDATE SET ordinal=excluded.ordinal,content=excluded.content,kind=excluded.kind,reference_answer=excluded.reference_answer,definition_revision=excluded.definition_revision`).run(id,questionNo,data.ordinal,content,String(data.kind),reference,revision)
  db.prepare('DELETE FROM question_key WHERE activity_id=? AND question_no=?').run(id,questionNo)
  db.prepare('DELETE FROM question_option WHERE activity_id=? AND question_no=?').run(id,questionNo)
  for(const [index,option] of options.entries())db.prepare('INSERT INTO question_option VALUES (?,?,?,?,?)').run(id,questionNo,option.optionId,index,option.text)
  if(data.kind==='single-choice')db.prepare('INSERT INTO question_key VALUES (?,?,?)').run(id,questionNo,String(data.correctOptionId))
  db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
  return {questionNo,revision}
}

export function questionList(db:Database.Database,id:string,teacher:boolean) {
  const phase=(db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as {phase:string}).phase
  const rows=db.prepare(`SELECT d.question_no AS questionNo,d.ordinal,d.content,d.kind,d.reference_answer AS referenceAnswer,d.definition_revision AS revision,m.unit_id AS unitId,k.correct_option_id AS correctOptionId,r.status FROM question_definition d LEFT JOIN unit_membership m USING(activity_id,question_no) LEFT JOIN question_key k USING(activity_id,question_no) LEFT JOIN question_round r USING(activity_id,question_no) WHERE d.activity_id=? ORDER BY d.ordinal`).all(id) as {questionNo:string;ordinal:number;content:string;kind:string;referenceAnswer:string|null;revision:number;unitId:string;correctOptionId:string|null;status:string|null}[]
  return rows.filter(q=>teacher||q.status==='open'||q.status==='closed').map(({correctOptionId,referenceAnswer,status,...q})=>({...q,options:db.prepare('SELECT option_id AS optionId,text FROM question_option WHERE activity_id=? AND question_no=? ORDER BY ordinal').all(id,q.questionNo),...(teacher?{correctOptionId,referenceAnswer}:phase==='results'?{referenceAnswer}:{})}))
}
