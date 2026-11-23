import type Database from 'better-sqlite3'
import {teacherProof,domainError} from '../activity/rules.ts'
import {uuid} from '../auth/validation.ts'
import {assertDestinationAvailable,syncDestinationBlockers} from './destination-lock.ts'

/** Legacy claims now cross the same writer boundary as versioned formal/display claims. */
export function legacyExportState(db:Database.Database,kind:string,d:Record<string,unknown>){
 return db.transaction(()=>{
  const id=String(d.id);teacherProof(db,id,d.actor)
  if(!uuid(d.attempt))return domainError('INVALID_INPUT')
  if(kind==='legacy-export-claim'){
   const a=db.prepare('SELECT phase,bonus_profile FROM activity WHERE id=?').get(id) as {phase:string;bonus_profile:string}
   if(a.phase!=='results'||a.bonus_profile==='extended')return domainError('WRONG_PHASE')
   if(typeof d.digest!=='string'||!/^[a-f0-9]{64}$/.test(d.digest))return domainError('INVALID_INPUT')
   assertDestinationAvailable(db,id)
   const previous=db.prepare("SELECT status FROM export_attempt WHERE activity_id=? AND target_plan_digest=? AND status IN ('pending','success','unknown') ORDER BY attempted_at DESC LIMIT 1").get(id,d.digest)
   db.prepare("INSERT INTO export_attempt VALUES (?,?,?,?,'pending')").run(d.attempt,id,d.digest,Date.now())
   syncDestinationBlockers(db)
   return {verifyBeforeRetry:Boolean(previous)}
  }
  if(kind!=='legacy-export-finish'||!['success','failed','unknown'].includes(String(d.status)))return domainError('INVALID_INPUT')
  const changed=db.prepare("UPDATE export_attempt SET status=? WHERE id=? AND activity_id=? AND status='pending'").run(String(d.status),d.attempt,id)
  if(changed.changes!==1)return domainError('EXPORT_STALE')
  syncDestinationBlockers(db)
  return true
 }).immediate()
}
