import {test,expect} from 'vitest'
import {scoringHttp} from '../fixtures/scoring/http'
test('student recovery uses bound group; teacher recovery verifies owner and activity',async()=>{
 const f=await scoringHttp()
 try{
  const s=await f.student('甲')
  expect((await f.request('student','/student/session','GET',undefined,s.cookie)).json()).toMatchObject({activityId:f.id,groupId:s.groupId,mode:'scoring-priority'})
  expect((await f.request('student','/student/session?groupId=other','GET',undefined,s.cookie)).statusCode).toBe(400)
  expect((await f.req(`/teacher/session?activityId=${f.id}`,undefined,f.teacher.cookie)).json().activity.mode).toBe('scoring-priority')
  expect((await f.req('/teacher/session?activityId=missing',undefined,f.teacher.cookie)).statusCode).toBe(404)
  const other=await f.account()
  expect((await f.req(`/teacher/session?activityId=${f.id}`,undefined,other.cookie)).statusCode).toBe(404)
  await f.db.execute([{sql:'UPDATE session SET expires_at=1'}])
  expect((await f.request('student','/student/session','GET',undefined,s.cookie)).statusCode).toBe(401)
 }finally{await f.close()}
})
