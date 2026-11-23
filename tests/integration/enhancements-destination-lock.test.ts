import {test,expect} from 'vitest'
import {enhancementFixture} from '../fixtures/enhancements/scenarios'
import {applyMigrations} from '../../apps/server/src/db/migrations'
import {reserveDestination,releaseDestination,assertDestinationAvailable,syncDestinationBlockers} from '../../apps/server/src/sheets/destination-lock'
import {legacyExportState} from '../../apps/server/src/sheets/write-coordinator'
import {exportState,recoverExports} from '../../apps/server/src/sheets/export-state'
import {randomUUID,createHash} from 'node:crypto'

function fixture(){const f=enhancementFixture();applyMigrations(f.db);f.db.prepare("UPDATE activity SET spreadsheet_id='sheet',sheet_id=0 WHERE id='fixture'").run();f.db.prepare("INSERT INTO activity(id,activity_code,name,owner_teacher_id,spreadsheet_id,sheet_id) VALUES ('second','654321','第二場','owner','sheet',0)").run();return f}
test('same-tab reservations isolate activities, released reservations require explicit versioned owner action',()=>{
 const f=fixture();try{
  const a=reserveDestination(f.db,'fixture',100);expect(a.reservationRevision).toBe(1)
  expect(()=>assertDestinationAvailable(f.db,'second')).toThrow('DESTINATION_IN_USE')
  expect(()=>reserveDestination(f.db,'second',200)).toThrow('DESTINATION_IN_USE')
  expect(()=>releaseDestination(f.db,'second',1,200)).toThrow('DESTINATION_IN_USE')
  expect(()=>releaseDestination(f.db,'fixture',0,200)).toThrow('VERSION_CONFLICT')
  releaseDestination(f.db,'fixture',1,200)
  expect(reserveDestination(f.db,'second',300).reservationRevision).toBe(3)
  expect(()=>releaseDestination(f.db,'fixture',1,400)).toThrow('DESTINATION_IN_USE')
 }finally{f.close()}
})

test('legacy and versioned formal claims share a writer barrier and revoked callbacks cannot clear it',()=>{
 const f=fixture(),db=f.db
 try{
  const token=createHash('sha256').update('coordinator-test').digest('hex'),actor={teacher_id:'owner',token_hash:token}
  db.prepare("INSERT INTO session(token_hash,role,teacher_id,expires_at) VALUES (?,'teacher','owner',4000000000000)").run(token)
  db.prepare("UPDATE activity SET phase='answer' WHERE id IN ('fixture','second')").run()
  db.prepare("UPDATE activity SET phase='results' WHERE id IN ('fixture','second')").run()
  const attempt=randomUUID()
  expect(legacyExportState(db,'legacy-export-claim',{id:'second',actor,attempt,digest:'a'.repeat(64)})).toEqual({verifyBeforeRetry:false})
  expect(()=>exportState(db,'export-claim',{id:'fixture',teacherId:'owner',requestId:randomUUID(),expectedResultRevision:0})).toThrow('DESTINATION_IN_USE')
  expect(()=>legacyExportState(db,'legacy-export-claim',{id:'second',actor,attempt:randomUUID(),digest:'b'.repeat(64)})).toThrow('DESTINATION_IN_USE')
  recoverExports(db)
  expect(()=>assertDestinationAvailable(db,'fixture')).toThrow('DESTINATION_IN_USE')
  db.prepare('DELETE FROM session WHERE token_hash=?').run(token)
  expect(()=>legacyExportState(db,'legacy-export-finish',{id:'second',actor,attempt,status:'success'})).toThrow('LOGIN_REQUIRED')
  expect(db.prepare('SELECT status FROM export_attempt WHERE id=?').get(attempt)).toEqual({status:'pending'})
 }finally{f.close()}
})
test('both legacy and verified pending/unknown operations create persistent multiple blockers; time alone cannot release',()=>{
 const f=fixture();try{
  reserveDestination(f.db,'fixture',1)
  f.db.prepare("INSERT INTO export_attempt VALUES ('legacy','fixture','digest',1,'unknown')").run()
  f.db.prepare("INSERT INTO verified_export(operation_id,activity_id,fence,result_revision,target_digest,lease_expires_at,request_id,request_digest,created_at,status,mutation_issued) VALUES ('verified','fixture',1,0,?,1,'request',?,1,'unknown',1)").run('d'.repeat(64),'e'.repeat(64))
  syncDestinationBlockers(f.db)
  expect(f.db.prepare('SELECT COUNT(*) AS n FROM sheet_destination_blocker').get()).toEqual({n:2})
  expect(()=>assertDestinationAvailable(f.db,'fixture')).toThrow('DESTINATION_IN_USE')
  expect(()=>releaseDestination(f.db,'fixture',1,9_999_999)).toThrow('DESTINATION_IN_USE')
  f.db.prepare("UPDATE export_attempt SET status='success' WHERE id='legacy'").run();syncDestinationBlockers(f.db)
  expect(f.db.prepare('SELECT COUNT(*) AS n FROM sheet_destination_blocker').get()).toEqual({n:1})
  expect(()=>assertDestinationAvailable(f.db,'fixture')).toThrow('DESTINATION_IN_USE')
  f.db.prepare("UPDATE verified_export SET status='success' WHERE operation_id='verified'").run();syncDestinationBlockers(f.db)
  releaseDestination(f.db,'fixture',1,10000)
  expect(()=>assertDestinationAvailable(f.db,'second')).not.toThrow()
 }finally{f.close()}
})
