import {test,expect,vi} from 'vitest'
import Database from 'better-sqlite3'
import {applyMigrations} from '../../apps/server/src/db/migrations'
import {studentCourseSummary} from '../../apps/server/src/courses/student-course-summary'

test('[009-ROW4] query count stays constant as course grows and uses course/membership indexes',()=>{
 const db=new Database(':memory:');applyMigrations(db)
 try{
  // Minimal query fixture: FK references are irrelevant to the isolated aggregation under test.
  db.pragma('foreign_keys=OFF')
  db.prepare("INSERT INTO course VALUES ('c','ABCDEFGHIJ','course','identity','teacher',1)").run()
  const spy=vi.spyOn(db,'prepare')
  studentCourseSummary(db,'c','g','m');expect(spy).toHaveBeenCalledTimes(1)
  const sql=spy.mock.calls[0][0];spy.mockRestore()
  for(let i=0;i<100;i++)db.prepare("INSERT INTO activity(id,activity_code,course_id,owner_teacher_id) VALUES (?,?,?,'teacher')").run('a'+i,String(i).padStart(6,'0'),'c')
  const queries=vi.spyOn(db,'prepare');const result=studentCourseSummary(db,'c','g','m');expect(queries).toHaveBeenCalledTimes(1);queries.mockRestore()
  expect(result.activities).toHaveLength(100);expect(result.publishedTotalScore).toBe(0)
  const plan=JSON.stringify(db.prepare('EXPLAIN QUERY PLAN '+sql).all('g','c','g','c'))
  expect(plan).toContain('activity_course');expect(plan).toContain('INDEX')
  expect(JSON.stringify(db.prepare("EXPLAIN QUERY PLAN SELECT * FROM course_membership WHERE course_id=? AND identity_id=? AND left_at IS NULL").all('c','i'))).toContain('course_membership_current')
 }finally{db.close()}
})

test('[009-ROW4] grouped component anchor is counted once and reads leave DB unchanged',()=>{
 const db=new Database(':memory:');applyMigrations(db);db.pragma('foreign_keys=OFF')
 try{
  db.exec("INSERT INTO course VALUES ('c','ABCDEFGHIJ','course','identity','teacher',1); INSERT INTO activity(id,activity_code,course_id,owner_teacher_id) VALUES ('a','123456','c','teacher'); INSERT INTO activity_group VALUES ('a','g','group','group'); INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES ('a','1','group','1',0); INSERT INTO unit_membership VALUES ('a','1','1（1）',0),('a','1','1（2）',1); INSERT INTO published_unit_state VALUES ('a','1',1,1); INSERT INTO score_component_state(activity_id,group_id,question_no,wager_score,speed_score) VALUES ('a','g','1（1）',3,4),('a','g','1（2）',0,0);")
  const before=db.prepare('SELECT total_changes() AS n').get()
  const s=studentCourseSummary(db,'c','g','m');expect(s.publishedTotalScore).toBe(7);expect(s.activities[0].totalScore).toBe(7)
  expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before)
 }finally{db.close()}
})
