import {test,expect} from 'vitest'
import {randomUUID,createHash} from 'node:crypto'
import {enhancementFixture} from '../fixtures/enhancements/scenarios'
import {applyMigrations} from '../../apps/server/src/db/migrations'
import {createWithPolicy,creationPolicyOrigin} from '../../apps/server/src/activity/create-policy'
import {createClassroomActivity,teachingOperation} from '../../apps/server/src/activity/teaching-engine'
import {freezePriority} from '../../apps/server/src/activity/priority-snapshot'

test.each([false,true])('only new provenance excludes unpublished scores from priority (%s)',fresh=>{
 const f=enhancementFixture(),db=f.db;applyMigrations(db)
 try{
  const hash=createHash('sha256').update('priority-owner').digest('hex')
  db.prepare("INSERT INTO session(token_hash,role,teacher_id,expires_at) VALUES (?,'teacher','owner',?)").run(hash,Date.now()+600000)
  const actor={teacher_id:'owner',token_hash:hash},body={name:'priority',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2}
  const a=(fresh?createWithPolicy(db,{actor,body}):createClassroomActivity(db,{actor,body})) as {activityId:string}
  const id=a.activityId
  for(const [i,q] of ['1','2'].entries())teachingOperation(db,'question-create',{id,actor,questionNo:q,unitId:q,ordinal:i,content:q,kind:'short',expectedRevision:i,requestId:randomUUID()})
  for(const g of ['A','B']){
   db.prepare('INSERT INTO activity_group VALUES (?,?,?,?)').run(id,g,g,g)
   db.prepare('INSERT INTO group_credential VALUES (?,?,?,1,1,1,NULL)').run(id,g,'fixture-hash')
   db.prepare("INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,?,?)").run(createHash('sha256').update(g).digest('hex'),Date.now()+600000,id,g)
   db.prepare('INSERT INTO student_session_guard VALUES (?,1,?)').run(createHash('sha256').update(g).digest('hex'),'generation')
  }
  // New activities default to all-at-once; this case is about sequential priority, so switch before start.
  db.prepare("UPDATE activity_rules SET opening_mode='sequential',priority_policy='lowest-current' WHERE activity_id=?").run(id)
  teachingOperation(db,'start',{id,actor,time:1000}) // edition 2 sequential: start opens unit 1
  for(const [i,g] of ['A','B'].entries())teachingOperation(db,'batch-submit',{id,group:g,studentActor:createHash('sha256').update(g).digest('hex'),unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',answerText:'answer',wager:i?1:3}],time:2100+i})
  // Simulate internal grading data that is not yet published; neither group has published points.
  db.prepare("UPDATE score_component_state SET wager_score=CASE group_id WHEN 'A' THEN 3 ELSE 1 END WHERE activity_id=?").run(id)
  db.prepare('UPDATE activity SET result_revision=9 WHERE id=?').run(id)
  db.prepare('UPDATE activity_rules SET public_version=7 WHERE activity_id=?').run(id)
  freezePriority(db,id,'2',3000)
  const groups=db.prepare('SELECT group_id FROM unit_priority_group WHERE activity_id=? AND unit_id=? ORDER BY group_id').all(id,'2')
  expect(groups).toEqual(fresh?[{group_id:'A'},{group_id:'B'}]:[{group_id:'B'}])
  expect(creationPolicyOrigin(db,id)).toBe(fresh?'fixed-v2-published':'historical')
  expect(db.prepare('SELECT score_basis_version FROM unit_priority_snapshot WHERE activity_id=? AND unit_id=?').get(id,'2')).toEqual({score_basis_version:fresh?7:9})
  const before=db.prepare('SELECT * FROM unit_priority_snapshot WHERE activity_id=?').all(id)
  freezePriority(db,id,'2',9000)
  expect(db.prepare('SELECT * FROM unit_priority_snapshot WHERE activity_id=?').all(id)).toEqual(before)
  if(fresh){
   db.prepare("UPDATE operation_receipt SET response='{}' WHERE activity_id=? AND kind='activity-create-v2'").run(id)
   expect(()=>creationPolicyOrigin(db,id)).toThrow('POLICY_ORIGIN_INVALID')
   expect(()=>freezePriority(db,id,'never-opened',10000)).toThrow('POLICY_ORIGIN_INVALID')
  }
 }finally{f.close()}
})
