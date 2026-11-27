import type Database from 'better-sqlite3'
import { record } from '../auth/validation.ts'
import { classroomRules,domainError,edition2 } from '../activity/rules.ts'

function boundedText(value: unknown, max: number, required: boolean) {
  if(!required&&(value===null||value===undefined))return null
  if(typeof value!=='string'||value.includes('\0')||Array.from(value.trim()).length>max||(required&&!value.trim()))return domainError('INVALID_QUESTION')
  return value.trim()
}

/** Edition 2 (OpenSpec parity): question text may be left blank. The schema needs non-empty text, so blank is stored as one space. */
export const BLANK_CONTENT=' '

export function questionCommand(db:Database.Database,id:string,kind:string,data:Record<string,unknown>) {
  if(kind==='question-bulk'){
    // Quick setup: questions 1..N as short-answer items with blank text; existing numbers are kept untouched.
    if(!edition2(classroomRules(db,id)))return domainError('CLASSROOM_NOT_READY')
    const activity=db.prepare('SELECT phase,revision FROM activity WHERE id=?').get(id) as {phase:string;revision:number}
    if(activity.phase!=='prepare')return domainError('WRONG_PHASE')
    if(activity.revision!==data.expectedRevision)return domainError('VERSION_CONFLICT')
    if(typeof data.count!=='number'||!Number.isInteger(data.count)||data.count<1||data.count>100)return domainError('INVALID_QUESTION')
    const total=db.prepare('SELECT COUNT(*) AS n FROM question WHERE activity_id=?').get(id) as {n:number}
    // New positions follow both saved questions and imported ones (imported questions take positions 0..n-1 by worksheet order).
    const imported=(db.prepare('SELECT COUNT(*) AS n FROM question WHERE activity_id=? AND target_row IS NOT NULL').get(id) as {n:number}).n
    let ordinal=Math.max(((db.prepare('SELECT MAX(ordinal) AS m FROM question_definition WHERE activity_id=?').get(id) as {m:number|null}).m??-1)+1,imported),created=0
    for(let n=1;n<=data.count;n++){
      const no=String(n)
      if(db.prepare('SELECT 1 FROM question WHERE activity_id=? AND main_no=?').get(id,no))continue
      if(total.n+created>=100)return domainError('QUESTION_LIMIT')
      db.prepare('INSERT INTO question VALUES (?,?,?,NULL,NULL,NULL,NULL,NULL)').run(id,no,no)
      db.prepare("INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES (?,?,'single',?,?)").run(id,no,no,ordinal)
      db.prepare('INSERT INTO unit_membership VALUES (?,?,?,0)').run(id,no,no)
      db.prepare("INSERT INTO question_definition(activity_id,question_no,ordinal,content,kind,reference_answer,definition_revision) VALUES (?,?,?,?,'short',NULL,0)").run(id,no,ordinal,BLANK_CONTENT)
      ordinal++;created++
    }
    db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
    return {created,revision:activity.revision+1}
  }
  if(kind==='question-unit-wager'){
    // 007: per-unit wager switch, only while preparing an edition-2 activity.
    const phase=(db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as {phase:string}).phase
    if(!edition2(classroomRules(db,id)))return domainError('CLASSROOM_NOT_READY')
    if(phase!=='prepare')return domainError('WRONG_PHASE')
    const unit=db.prepare('SELECT wager_enabled AS wagerEnabled,revision FROM question_unit WHERE activity_id=? AND id=?').get(id,String(data.unitId??'')) as {wagerEnabled:number;revision:number}|undefined
    if(!unit)return domainError('NOT_FOUND')
    if(typeof data.wagerEnabled!=='boolean')return domainError('INVALID_INPUT')
    if(unit.revision!==data.expectedRevision)return domainError('VERSION_CONFLICT')
    if(Boolean(unit.wagerEnabled)===data.wagerEnabled)return {unitId:data.unitId,wagerEnabled:data.wagerEnabled,revision:unit.revision}
    db.prepare('UPDATE question_unit SET wager_enabled=?,revision=revision+1 WHERE activity_id=? AND id=?').run(Number(data.wagerEnabled),id,String(data.unitId))
    db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
    return {unitId:data.unitId,wagerEnabled:data.wagerEnabled,revision:unit.revision+1}
  }
  const questionNo=String(data.questionNo??''),match=/^([1-9]\d*)(?:（([1-9]\d*)）)?$/.exec(questionNo)
  if(!match)return domainError('INVALID_QUESTION')
  const activity=db.prepare('SELECT phase,revision FROM activity WHERE id=?').get(id) as {phase:string;revision:number}
  const old=db.prepare('SELECT definition_revision,ordinal,reference_answer FROM question_definition WHERE activity_id=? AND question_no=?').get(id,questionNo) as {definition_revision:number;ordinal:number;reference_answer:string|null}|undefined
  if(kind==='question-sheet-reference'){
    // 007: after a question closes the teacher may write their reference answer to the sheet instead of the candidate.
    const round=db.prepare('SELECT status FROM question_round WHERE activity_id=? AND question_no=?').get(id,questionNo) as {status:string}|undefined
    if(!edition2(classroomRules(db,id)))return domainError('CLASSROOM_NOT_READY')
    if(!old||round?.status!=='closed')return domainError('ROUND_CLOSED')
    if(typeof data.useReference!=='boolean')return domainError('INVALID_INPUT')
    if(old.definition_revision!==data.expectedRevision)return domainError('VERSION_CONFLICT')
    if(data.useReference&&!old.reference_answer)return domainError('REFERENCE_REQUIRED')
    db.prepare('UPDATE question_definition SET sheet_use_reference=?,definition_revision=definition_revision+1 WHERE activity_id=? AND question_no=?').run(Number(data.useReference),id,questionNo)
    db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
    return {questionNo,useReference:data.useReference,revision:old.definition_revision+1}
  }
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
  const blankAllowed=edition2(classroomRules(db,id))&&typeof data.content==='string'&&!data.content.trim()
  const content=blankAllowed?BLANK_CONTENT:boundedText(data.content,2000,true),reference=boundedText(data.referenceAnswer,2000,false)
  const multiple=data.kind==='multiple-choice'
  if(multiple&&!edition2(classroomRules(db,id)))return domainError('INVALID_QUESTION')
  if(!['short','single-choice','multiple-choice'].includes(String(data.kind))||typeof data.ordinal!=='number'||!Number.isSafeInteger(data.ordinal)||data.ordinal<0||data.unitId!==match[1])return domainError('INVALID_QUESTION')
  const options:{optionId:string;text:string}[]=[]
  let correctIds:string[]=[]
  if(data.kind==='single-choice'||multiple){
    if(!Array.isArray(data.options)||data.options.length<2||data.options.length>8)return domainError('INVALID_OPTIONS')
    for(const item of data.options){const o=record(item,['optionId','text']);if(!o||typeof o.optionId!=='string'||!/^[\w-]{1,64}$/.test(o.optionId))return domainError('INVALID_OPTIONS');if(typeof o.text!=='string'||!o.text.trim()||o.text.includes('\0')||Array.from(o.text.trim()).length>200)return domainError('INVALID_OPTIONS');options.push({optionId:o.optionId,text:o.text.trim()})}
    if(new Set(options.map(o=>o.optionId)).size!==options.length||new Set(options.map(o=>o.text)).size!==options.length||(!multiple&&!options.some(o=>o.optionId===data.correctOptionId)))return domainError('INVALID_OPTIONS')
    if(multiple){
      if(data.correctOptionId!==undefined||!Array.isArray(data.correctOptionIds)||!data.correctOptionIds.length||data.correctOptionIds.some(k=>typeof k!=='string'||!options.some(o=>o.optionId===k))||new Set(data.correctOptionIds).size!==data.correctOptionIds.length)return domainError('INVALID_OPTIONS')
      correctIds=data.correctOptionIds as string[]
    }else if(data.correctOptionIds!==undefined)return domainError('INVALID_OPTIONS')
  }else if(data.correctOptionId!==undefined||data.correctOptionIds!==undefined||(data.options!==undefined&&(!Array.isArray(data.options)||data.options.length)))return domainError('INVALID_OPTIONS')
  const canonical=db.prepare('SELECT target_row AS row,target_col AS col FROM question WHERE activity_id=? AND question_no=?').get(id,questionNo) as {row:number|null;col:number|null}|undefined
  // An imported question keeps its worksheet position (rank by answer cell) instead of the client's guess, so filling
  // imported questions in any order can never give two questions the same position.
  const ordinal=canonical?.row!=null&&canonical.col!=null?(db.prepare('SELECT COUNT(*) AS n FROM question WHERE activity_id=? AND target_row IS NOT NULL AND (target_row<? OR (target_row=? AND target_col<?))').get(id,canonical.row,canonical.row,canonical.col) as {n:number}).n:data.ordinal as number
  if(!canonical){const count=db.prepare('SELECT COUNT(*) AS n FROM question WHERE activity_id=?').get(id) as {n:number};if(count.n>=100)return domainError('QUESTION_LIMIT');db.prepare('INSERT INTO question VALUES (?,?,?,?,NULL,NULL,NULL,NULL)').run(id,questionNo,match[1],match[2]??null)}
  const unit=db.prepare('SELECT kind FROM question_unit WHERE activity_id=? AND id=?').get(id,match[1]) as {kind:string}|undefined
  const unitKind=match[2]?'group':'single'
  if(unit&&unit.kind!==unitKind)return domainError('INVALID_UNIT')
  if(!unit)db.prepare('INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES (?,?,?,?,?)').run(id,match[1],unitKind,match[1],ordinal)
  const member=db.prepare('SELECT 1 FROM unit_membership WHERE activity_id=? AND question_no=?').get(id,questionNo)
  if(!member){const count=db.prepare('SELECT COUNT(*) AS n FROM unit_membership WHERE activity_id=? AND unit_id=?').get(id,match[1]) as {n:number};if(count.n>=20)return domainError('UNIT_LIMIT');db.prepare('INSERT INTO unit_membership VALUES (?,?,?,?)').run(id,match[1],questionNo,count.n)}
  const revision=(old?.definition_revision??-1)+1
  db.prepare(`INSERT INTO question_definition(activity_id,question_no,ordinal,content,kind,reference_answer,definition_revision) VALUES (?,?,?,?,?,?,?) ON CONFLICT(activity_id,question_no) DO UPDATE SET ordinal=excluded.ordinal,content=excluded.content,kind=excluded.kind,reference_answer=excluded.reference_answer,definition_revision=excluded.definition_revision`).run(id,questionNo,ordinal,content,multiple?'single-choice':String(data.kind),reference,revision)
  db.prepare('UPDATE question_definition SET choice_mode=? WHERE activity_id=? AND question_no=?').run(multiple?'multiple':'single',id,questionNo)
  db.prepare('DELETE FROM question_correct_option WHERE activity_id=? AND question_no=?').run(id,questionNo)
  db.prepare('DELETE FROM question_key WHERE activity_id=? AND question_no=?').run(id,questionNo)
  db.prepare('DELETE FROM question_option WHERE activity_id=? AND question_no=?').run(id,questionNo)
  for(const [index,option] of options.entries())db.prepare('INSERT INTO question_option VALUES (?,?,?,?,?)').run(id,questionNo,option.optionId,index,option.text)
  if(data.kind==='single-choice')db.prepare('INSERT INTO question_key VALUES (?,?,?)').run(id,questionNo,String(data.correctOptionId))
  for(const optionId of correctIds)db.prepare('INSERT INTO question_correct_option VALUES (?,?,?)').run(id,questionNo,optionId)
  db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
  return {questionNo,revision}
}

export function questionList(db:Database.Database,id:string,teacher:boolean) {
  const phase=(db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as {phase:string}).phase
  const rows=db.prepare(`SELECT d.question_no AS questionNo,d.ordinal,d.content,d.kind,d.choice_mode AS choiceMode,d.sheet_use_reference AS sheetUseReference,d.reference_answer AS referenceAnswer,d.definition_revision AS revision,m.unit_id AS unitId,k.correct_option_id AS correctOptionId,r.status FROM question_definition d LEFT JOIN unit_membership m USING(activity_id,question_no) LEFT JOIN question_key k USING(activity_id,question_no) LEFT JOIN question_round r USING(activity_id,question_no) WHERE d.activity_id=? ORDER BY d.ordinal`).all(id) as {questionNo:string;ordinal:number;content:string;kind:string;choiceMode:string;sheetUseReference:number;referenceAnswer:string|null;revision:number;unitId:string;correctOptionId:string|null;status:string|null}[]
  const second=edition2(classroomRules(db,id))
  return rows.filter(q=>teacher||q.status==='open'||q.status==='closed').map(({correctOptionId,referenceAnswer,status,choiceMode,sheetUseReference,...q})=>({...q,kind:choiceMode==='multiple'?'multiple-choice':q.kind,options:db.prepare('SELECT option_id AS optionId,text FROM question_option WHERE activity_id=? AND question_no=? ORDER BY ordinal').all(id,q.questionNo),...(teacher?{correctOptionId,referenceAnswer,...(choiceMode==='multiple'?{correctOptionIds:(db.prepare('SELECT o.option_id FROM question_correct_option k JOIN question_option o USING(activity_id,question_no,option_id) WHERE k.activity_id=? AND k.question_no=? ORDER BY o.ordinal').all(id,q.questionNo) as {option_id:string}[]).map(k=>k.option_id)}:{}),...(second?{sheetUseReference:Boolean(sheetUseReference),status}:{})}:phase==='results'||(second&&status==='closed')?{referenceAnswer}:{})}))
}
