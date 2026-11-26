import type Database from 'better-sqlite3'
import { classroomRules, domainError, edition2 } from './rules.ts'
import { record } from '../auth/validation.ts'
import { resultsSnapshot } from './results-resolver.ts'
import { reserveDestination } from '../sheets/destination-lock.ts'

export function changePolicy(db:Database.Database,id:string,teacherId:string,data:Record<string,unknown>) {
  const rules=classroomRules(db,id)!,activity=db.prepare('SELECT phase FROM activity WHERE id=?').get(id) as {phase:string}
  if(activity.phase!=='prepare')return domainError('WRONG_PHASE')
  if(data.expectedRevision!==rules.rules_revision)return domainError('VERSION_CONFLICT')
  if(typeof data.publicScoresEnabled!=='boolean'||typeof data.liveSheetEnabled!=='boolean'||!['sequential','all'].includes(String(data.openingMode)))return domainError('INVALID_INPUT')
  const second=edition2(rules)
  // 007 options exist only for edition 2; edition 1 keeps its exact request shape.
  for(const field of ['priorityEnabled','syncAfterClose','previousAutoMatch'])if(data[field]!==undefined&&(!second||typeof data[field]!=='boolean'))return domainError('INVALID_INPUT')
  const autoMatch=data.previousAutoMatch===true,syncAfterClose=data.syncAfterClose===true
  if(syncAfterClose&&!data.liveSheetEnabled)return domainError('INVALID_INPUT')
  // Edition 2 (OpenSpec parity): an imported sheet is always written back after each question closes, set at start; the request's
  // liveSheetEnabled/syncAfterClose are ignored and the stored values kept.
  const liveSheet=second?Boolean(rules.live_sheet_enabled):Boolean(data.liveSheetEnabled)
  const previous=data.priorityPolicy==='previous-final'
  if((data.openingMode==='sequential'&&data.priorityPolicy!=='lowest-current')||(data.openingMode==='all'&&!['previous-final','none'].includes(String(data.priorityPolicy))))return domainError('INVALID_PRIORITY')
  const mappings=Array.isArray(data.groupMappings)?data.groupMappings:[]
  if(!previous&&(data.previousActivityId!==undefined&&data.previousActivityId!==null||mappings.length||autoMatch))return domainError('INVALID_PRIORITY')
  if(autoMatch&&mappings.length)return domainError('INVALID_PRIORITY')
  let source:ReturnType<typeof resultsSnapshot>
  if(previous){
    if(typeof data.previousActivityId!=='string'||data.previousActivityId===id)return domainError('INVALID_PRIORITY')
    source=resultsSnapshot(db,data.previousActivityId,teacherId)
    // Edition 2 (OpenSpec parity): an ended activity of the same course (or, for standalone activities, the teacher's standalone ones);
    // answers still pending are allowed. Edition 1 keeps "fully graded, any activity of the teacher".
    const sameScope=Boolean(db.prepare('SELECT 1 FROM activity a JOIN activity b ON b.id=? WHERE a.id=? AND a.course_id IS b.course_id').get(data.previousActivityId,id))
    if(!source||source.phase!=='results'||(second?!sameScope:source.questions.some(q=>q.submissions.some(s=>s.status==='pending'))))return domainError('INVALID_PRIORITY')
    if(data.previousResultRevision!==source.resultRevision)return domainError('VERSION_CONFLICT')
    if((!autoMatch&&!mappings.length)||mappings.length>200)return domainError('INVALID_PRIORITY')
  }
  const rows=mappings.map(value=>{
    const row=record(value,['groupId','sourceGroupId'])
    if(!row||typeof row.groupId!=='string'||typeof row.sourceGroupId!=='string'||!db.prepare('SELECT 1 FROM activity_group WHERE activity_id=? AND id=?').get(id,row.groupId))return domainError('INVALID_PRIORITY')
    const group=source?.groups.find(g=>g.id===row.sourceGroupId)
    if(!group)return domainError('INVALID_PRIORITY')
    return {groupId:row.groupId,sourceGroupId:row.sourceGroupId,total:group.totalScore}
  })
  if(new Set(rows.map(r=>r.groupId)).size!==rows.length||new Set(rows.map(r=>r.sourceGroupId)).size!==rows.length)return domainError('INVALID_PRIORITY')
  if(!second&&data.liveSheetEnabled){
    // Explicit preflight: a writable mapping, the owner's current Google authorization and an uncontested destination.
    const sheet=db.prepare('SELECT spreadsheet_id,sheet_id,sheet_title FROM activity WHERE id=?').get(id) as {spreadsheet_id:string|null;sheet_id:number|null;sheet_title:string|null}
    if(!sheet.spreadsheet_id||sheet.sheet_id===null||!sheet.sheet_title||!db.prepare('SELECT 1 FROM question WHERE activity_id=? AND sheet_id=? AND target_row IS NOT NULL').get(id,sheet.sheet_id))return domainError('MAPPING_REQUIRED')
    if(data.displayAuthorized!==true)return domainError('GOOGLE_AUTH_REQUIRED')
    reserveDestination(db,id,Number(data.time??Date.now()))
  }else if(!second&&rules.live_sheet_enabled)db.prepare('UPDATE sheet_destination_reservation SET released_at=?,reservation_revision=reservation_revision+1 WHERE owner_activity_id=? AND released_at IS NULL').run(Number(data.time??Date.now()),id)
  db.prepare('DELETE FROM previous_group_mapping WHERE activity_id=?').run(id)
  for(const row of rows)db.prepare('INSERT INTO previous_group_mapping VALUES (?,?,?,?,?,?)').run(id,row.groupId,String(data.previousActivityId),row.sourceGroupId,source!.resultRevision,row.total)
  db.prepare('UPDATE activity_rules SET opening_mode=?,priority_policy=?,previous_activity_id=?,public_scores_enabled=?,live_sheet_enabled=?,rules_revision=rules_revision+1 WHERE activity_id=?').run(String(data.openingMode),String(data.priorityPolicy),previous?String(data.previousActivityId):null,Number(data.publicScoresEnabled),Number(liveSheet),id)
  if(second)db.prepare('UPDATE activity_rules SET priority_enabled=?,previous_auto_match=? WHERE activity_id=?').run(data.priorityEnabled===false?0:1,Number(autoMatch),id)
  db.prepare('UPDATE activity SET revision=revision+1 WHERE id=?').run(id)
  return {revision:rules.rules_revision+1}
}
