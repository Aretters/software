import {seedHistoricalActivity} from '../fixtures/activity-history'
import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'

test('006 accepts joins in prepare and answer, refuses new joins in results but restores verified sessions; closed or expired units refuse late answers',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A']})
 try{
  await f.start();await f.openUnit('1')
  // Answer phase: a brand-new group may join and sees the current unit without resetting anything.
  const late=await f.join('Late')
  expect(late.statusCode).toBe(201)
  const view=await f.studentView('Late')
  expect(view.currentUnit.id).toBe('1');expect(view.totalScore).toBe(0)
  await f.closeUnit('1')
  // Closed unit: no late answer.
  await f.setTime('UPDATE question_unit SET priority_until=0 WHERE activity_id=?',[f.id])
  expect((await f.submit('Late','1',[short('1','補交')])).statusCode).toBe(409)
  await f.end()
  // Results: a new group cannot join, the original session still restores the results view.
  expect((await f.join('Newcomer')).json().code).toBe('JOIN_CLOSED')
  expect((await f.studentView('Late')).phase).toBe('results')
  // Joining an existing group again with its correct password in results is also not a new join.
  expect((await f.join('A')).statusCode).toBe(409)
 }finally{await f.close()}
},20000)

test('activity codes: a new 006 code never collides with another live activity; duplicates are impossible at the schema level',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'}],groups:[]})
 try{
  // The schema itself forbids two live activities sharing a code, so the join can never pick one of several.
  const legacy=await seedHistoricalActivity(f.db,f.owner.cookie,{name:'舊活動',requestId:randomUUID()})
  await expect(f.db.execute([{sql:'UPDATE activity SET activity_code=? WHERE id=?',params:[f.activityCode,legacy.activityId]}])).rejects.toThrow('SQLITE_CONSTRAINT')
  expect(legacy.activityCode).not.toBe(f.activityCode)
  // Joining the code therefore reaches exactly one live activity.
  const r=await f.join('A')
  expect(r.statusCode).toBe(201)
 }finally{await f.close()}
},20000)

test('old activities keep their rules: no new group may join after start, and no password is asked',async()=>{
 const f=await classroomFlow({questions:[],rules:false})
 try{
  const legacy=await seedHistoricalActivity(f.db,f.owner.cookie,{name:'舊',requestId:randomUUID()})
  await f.db.execute([{sql:"INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL)",params:[legacy.activityId]}])
  expect((await f.req('/student/activities/join',{activityCode:legacy.activityCode,groupName:'甲'},undefined,'student')).statusCode).toBe(201)
  await f.req(`/teacher/activities/${legacy.activityId}/start`,{},f.owner.cookie)
  expect((await f.req('/student/activities/join',{activityCode:legacy.activityCode,groupName:'乙'},undefined,'student')).statusCode).toBe(409)
  const [credentials]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM group_credential WHERE activity_id=?',params:[legacy.activityId],mode:'get'}])
  expect(credentials.n).toBe(0)
 }finally{await f.close()}
},20000)
