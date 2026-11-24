import {test,expect} from 'vitest'
import {enhancementFixture} from '../fixtures/enhancements/scenarios'
import {applyMigrations} from '../../apps/server/src/db/migrations'
import {refreshDisplay,scheduleDisplay} from '../../apps/server/src/sheets/display-outbox'
import {displayWorkerOperation,recoverDisplay,type DisplayPlan} from '../../apps/server/src/sheets/display-plan'
import {reserveDestination} from '../../apps/server/src/sheets/destination-lock'
import {closedClassroom} from '../fixtures/enhancements/closed'

test('outbox persists overflow beyond 32 waiting activities and reschedules it without dropping desired generations',()=>{
 const f=enhancementFixture(),db=f.db;applyMigrations(db)
 try{
  for(let i=0;i<33;i++){
   const id='queue-'+i
   db.prepare("INSERT INTO activity(id,activity_code,owner_teacher_id,mode,bonus_profile,spreadsheet_id,sheet_id) VALUES (?,?,'owner','scoring-priority','extended',?,0)").run(id,String(100000+i),'sheet-'+i)
   db.prepare('INSERT INTO activity_rules(activity_id,live_sheet_enabled) VALUES (?,1)').run(id)
   db.prepare("UPDATE activity SET phase='answer' WHERE id=?").run(id)
   db.prepare("INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL)").run(id)
   refreshDisplay(db,id,100)
  }
  expect(db.prepare("SELECT COUNT(*) AS n FROM display_outbox WHERE state='waiting'").get()).toEqual({n:32})
  expect(db.prepare("SELECT state,desired_revision FROM display_selection WHERE activity_id='queue-32'").get()).toEqual({state:'blocked-capacity',desired_revision:1})
  expect(db.prepare("SELECT desired_generation,processed_generation,next_attempt_at FROM display_outbox WHERE activity_id='queue-32'").get()).toEqual({desired_generation:1,processed_generation:0,next_attempt_at:600})
  // The scanner retries persisted work after an earlier operation drains.
  db.prepare("UPDATE display_outbox SET state='idle' WHERE activity_id='queue-0'").run()
  scheduleDisplay(db,'queue-32',800)
  expect(db.prepare("SELECT state,desired_generation FROM display_outbox WHERE activity_id='queue-32'").get()).toEqual({state:'waiting',desired_generation:1})
  refreshDisplay(db,'queue-32',900)
  expect(db.prepare("SELECT desired_generation,next_attempt_at FROM display_outbox WHERE activity_id='queue-32'").get()).toEqual({desired_generation:1,next_attempt_at:600})
 }finally{f.close()}
})

test('unknown blocks scheduling while retaining coalesced desired data; running work is not overwritten',()=>{
 const f=enhancementFixture(),db=f.db;applyMigrations(db)
 try{
  db.prepare("UPDATE activity SET spreadsheet_id='sheet',sheet_id=0 WHERE id='fixture'").run()
  db.prepare("INSERT INTO activity_rules(activity_id,live_sheet_enabled) VALUES ('fixture',1)").run()
  db.prepare("UPDATE activity SET phase='answer' WHERE id='fixture'").run()
  db.prepare("INSERT INTO export_attempt VALUES ('unknown','fixture','digest',1,'unknown')").run()
  refreshDisplay(db,'fixture',100)
  expect(db.prepare("SELECT state,desired_generation FROM display_outbox WHERE activity_id='fixture'").get()).toEqual({state:'blocked',desired_generation:1})
  expect(db.prepare("SELECT DISTINCT state FROM display_selection").all()).toEqual([{state:'blocked-unknown'}])
  db.prepare("UPDATE export_attempt SET status='failed' WHERE id='unknown'").run();scheduleDisplay(db,'fixture',200)
  expect(db.prepare("SELECT state FROM display_outbox").get()).toEqual({state:'waiting'})
  db.prepare("UPDATE display_outbox SET state='running'").run();scheduleDisplay(db,'fixture',300)
  expect(db.prepare("SELECT state FROM display_outbox").get()).toEqual({state:'running'})
 }finally{f.close()}
})

function liveFixture(){
 const f=closedClassroom(true),db=f.db
 db.prepare("UPDATE activity SET import_fingerprint='fp' WHERE id='fixture'").run()
 db.prepare("UPDATE question SET sheet_id=0 WHERE activity_id='fixture'").run()
 reserveDestination(db,'fixture',1)
 // Q1 has seen four desired versions, Q2 two, so the plan pins different per-question revisions.
 db.prepare("INSERT INTO display_selection(activity_id,question_no,desired_value_json,desired_revision) VALUES ('fixture','1（1）','\"[待確認] 答案A\"',4),('fixture','1（2）','\"7\"',2)").run()
 db.prepare("INSERT INTO display_outbox(activity_id,spreadsheet_id,sheet_id,desired_generation,state,next_attempt_at) VALUES ('fixture','fixture-sheet',0,7,'waiting',1)").run()
 return f
}

test('G7 plan pins Q1/r4 and Q2/r2; Q1 moving to r5 during I/O leaves it pending and processed=7<desired=8',()=>{
 const f=liveFixture(),db=f.db
 try{
  const plan=displayWorkerOperation(db,'claim',{now:10}) as DisplayPlan
  expect(plan.generation).toBe(7)
  expect(plan.items.map(i=>[i.questionNo,i.expectedDesiredRevision])).toEqual([['1（1）',4],['1（2）',2]])
  // Only one external operation at a time, globally.
  expect(displayWorkerOperation(db,'claim',{now:11})).toBeNull()
  // Writer transaction during I/O: Q1 changes, generation advances once.
  db.prepare("UPDATE display_selection SET desired_value_json='\"答案A\"',desired_revision=5,provisional_marker=0 WHERE question_no='1（1）'").run()
  db.prepare("UPDATE display_outbox SET desired_generation=8").run()
  // The immutable plan cannot be edited after the fact.
  expect(()=>db.prepare("UPDATE display_plan_item SET typed_expected_json='1'").run()).toThrow('display plan immutable')
  const state=(kind:string,extra:Record<string,unknown>={})=>displayWorkerOperation(db,kind,{operationId:plan.operationId,fence:plan.fence,now:20,...extra})
  state('issued');state('terminal')
  // Partial readback mismatch never settles the plan.
  expect(()=>state('finish',{status:'success',verified:{'1（1）':'[待確認] 答案A','1（2）':'錯'}})).toThrow('READBACK_MISMATCH')
  expect(state('finish',{status:'success',verified:{'1（1）':'[待確認] 答案A','1（2）':'7'}})).toEqual({status:'success'})
  expect(db.prepare("SELECT question_no AS q,state,last_verified_revision AS v FROM display_selection ORDER BY question_no").all()).toEqual([{q:'1（1）',state:'pending',v:4},{q:'1（2）',state:'synced',v:2}])
  expect(db.prepare("SELECT desired_generation AS d,processed_generation AS p,state FROM display_outbox").get()).toEqual({d:8,p:7,state:'waiting'})
  // The next plan (G8) carries only the latest wanted value.
  const next=displayWorkerOperation(db,'claim',{now:1000}) as DisplayPlan
  expect([next.generation,next.items[0].expected,next.items[0].before]).toEqual([8,'答案A','[待確認] 答案A'])
 }finally{f.close()}
})

test('restart after an issued display write keeps unknown and the barrier; a not-yet-issued plan is retried from its persisted state',()=>{
 const f=liveFixture(),db=f.db
 try{
  const plan=displayWorkerOperation(db,'claim',{now:10}) as DisplayPlan
  displayWorkerOperation(db,'issued',{operationId:plan.operationId,fence:plan.fence,now:11})
  // Simulated restart: the export recovery marks the issued operation unknown, then display recovery reclassifies the outbox.
  db.prepare("UPDATE verified_export SET status='unknown' WHERE operation_id=?").run(plan.operationId)
  recoverDisplay(db,100)
  expect(db.prepare("SELECT state FROM display_outbox").get()).toEqual({state:'blocked'})
  expect(db.prepare("SELECT DISTINCT state FROM display_selection").all()).toEqual([{state:'blocked-unknown'}])
  // Time passing cannot release it: claims keep refusing while the unknown blocker exists.
  expect(displayWorkerOperation(db,'claim',{now:9_999_999})).toBeNull()
  expect(db.prepare("SELECT COUNT(*) AS n FROM display_plan_item WHERE operation_id=?").get(plan.operationId)).toEqual({n:2})
 }finally{f.close()}
})

test('an expired lease without an issued write fails the plan and re-queues the latest desired state',()=>{
 const f=liveFixture(),db=f.db
 try{
  const plan=displayWorkerOperation(db,'claim',{now:10}) as DisplayPlan
  expect(displayWorkerOperation(db,'claim',{now:10+60_000})).toBeNull()
  expect(db.prepare('SELECT status FROM verified_export WHERE operation_id=?').get(plan.operationId)).toEqual({status:'failed'})
  expect(db.prepare("SELECT state FROM display_outbox").get()).toEqual({state:'waiting'})
  expect(()=>displayWorkerOperation(db,'renew',{operationId:plan.operationId,fence:plan.fence,now:10+60_001})).toThrow('EXPORT_STALE')
  const retry=displayWorkerOperation(db,'claim',{now:10+70_000}) as DisplayPlan
  expect(retry.fence).toBe(plan.fence+1)
 }finally{f.close()}
})

import {verifyDisplayLayout} from '../../apps/server/src/sheets/display-worker'
import {parseGuidedNotes as parseNotes,type Grid as SheetGrid} from '../../apps/server/src/sheets/import'

test('display layout check: formula targets and third-party layout changes are refused before any write',()=>{
 const grid:SheetGrid={sheetId:1,cells:{B2:'題號',G2:'作答',B5:1,G5:'（1）',G6:'（2）'},merges:['G2:H2','B5:B6']}
 const parsed=parseNotes(grid,2)
 const plan={sheetId:1,fingerprint:parsed.fingerprint,layout:parsed.questions.map(q=>({row:q.row,col:q.col,baseline:q.baseline}))}
 expect(()=>verifyDisplayLayout(plan,{...grid,cells:{...grid.cells,[parsed.questions[0].cell]:'[待確認] 甲'}})).not.toThrow()
 expect(()=>verifyDisplayLayout(plan,{...grid,cells:{...grid.cells,[parsed.questions[0].cell]:'=SUM(A1)'},formulaCells:[parsed.questions[0].cell]})).toThrow('公式')
 expect(()=>verifyDisplayLayout(plan,{...grid,cells:{...grid.cells,B5:2}})).toThrow('版面')
 expect(()=>verifyDisplayLayout(plan,{...grid,sheetId:9})).toThrow('版面')
})
