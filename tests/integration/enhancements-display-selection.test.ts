import {test,expect} from 'vitest'
import {closedClassroom} from '../fixtures/enhancements/closed'
import {refreshDisplay} from '../../apps/server/src/sheets/display-outbox'

test('display selects earliest non-wrong, preserves pending candidate before later correct, and restores typed baselines',()=>{
 const f=closedClassroom(true),db=f.db
 try{
  refreshDisplay(db,'fixture',100)
  const read=()=>db.prepare("SELECT source_group_id,desired_value_json,desired_revision,provisional_marker FROM display_selection WHERE activity_id='fixture' AND question_no='1（1）'").get() as {source_group_id:string|null;desired_value_json:string;desired_revision:number;provisional_marker:number}
  expect(read()).toEqual({source_group_id:'A',desired_value_json:JSON.stringify('[待確認] 答案A'),desired_revision:1,provisional_marker:1})
  refreshDisplay(db,'fixture',200);expect(read().desired_revision).toBe(1)
  db.prepare("UPDATE judgment SET status='incorrect',revision=revision+1 WHERE group_id='A'").run()
  db.prepare("UPDATE judgment SET status='correct',revision=revision+1 WHERE group_id='C'").run()
  refreshDisplay(db,'fixture',300);expect(read().source_group_id).toBe('B');expect(read().provisional_marker).toBe(1)
  db.prepare("UPDATE judgment SET status='incorrect',revision=revision+1 WHERE group_id='B'").run()
  refreshDisplay(db,'fixture',400);expect(read().source_group_id).toBe('C');expect(read().desired_value_json).toBe(JSON.stringify('答案C'))
  db.prepare("UPDATE judgment SET status='incorrect',revision=revision+1").run();refreshDisplay(db,'fixture',500)
  expect(read().source_group_id).toBeNull();expect(read().desired_value_json).toBe('null')
  expect(db.prepare("SELECT desired_value_json FROM display_selection WHERE question_no='1（2）'").get()).toEqual({desired_value_json:'7'})
 }finally{f.close()}
})
test('open-unit display ignores hidden automatic judgment, and unmapped questions never produce external work',()=>{
 const f=closedClassroom(true),db=f.db
 try{
  // A separate open unit proves that neither effective nor automatic correctness filters private submissions.
  db.prepare("INSERT INTO question VALUES ('fixture','2','2',NULL,0,3,1,NULL),('fixture','3','3',NULL,NULL,NULL,NULL,NULL)").run()
  db.prepare("INSERT INTO question_round(activity_id,question_no,ordinal,status,opened_at) VALUES ('fixture','2',2,'open',1)").run()
  db.prepare("INSERT INTO submission VALUES ('fixture','A','2','首份答案',1,6,0)").run()
  db.prepare("INSERT INTO judgment VALUES ('fixture','A','2','incorrect',1)").run()
  refreshDisplay(db,'fixture',100)
  expect(db.prepare("SELECT desired_value_json FROM display_selection WHERE question_no='2'").get()).toEqual({desired_value_json:JSON.stringify('[待確認] 首份答案')})
  expect(db.prepare("SELECT 1 FROM display_selection WHERE question_no='3'").get()).toBeUndefined()
 }finally{f.close()}
})
