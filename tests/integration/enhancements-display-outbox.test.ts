import {test,expect} from 'vitest'
import {enhancementFixture} from '../fixtures/enhancements/scenarios'
import {applyMigrations} from '../../apps/server/src/db/migrations'
import {refreshDisplay,scheduleDisplay} from '../../apps/server/src/sheets/display-outbox'

test('outbox persists overflow beyond 32 waiting activities and reschedules it without dropping desired generations',()=>{
 const f=enhancementFixture(),db=f.db;applyMigrations(db)
 try{
  for(let i=0;i<33;i++){
   const id='queue-'+i
   db.prepare("INSERT INTO activity(id,activity_code,owner_teacher_id,mode,bonus_profile,spreadsheet_id,sheet_id) VALUES (?,?,'owner','scoring-priority','extended',?,0)").run(id,String(100000+i),'sheet-'+i)
   db.prepare('INSERT INTO activity_rules(activity_id,live_sheet_enabled) VALUES (?,1)').run(id)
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
