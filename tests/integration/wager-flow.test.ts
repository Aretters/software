import {test,expect} from 'vitest'
import {scoringHttp} from '../fixtures/scoring/http'
import {randomUUID} from 'node:crypto'
test('teacher UI contract can start, open, submit, close, judge and rejudge after end',async()=>{
 const f=await scoringHttp()
 try{
  const s=await f.student('甲'),other=await f.student('乙')
  expect((await f.owner('start')).statusCode).toBe(200)
  expect((await f.owner('rounds/open',f.opBody('1',0))).statusCode).toBe(200)
  const url=`/student/activities/${f.id}/submissions`
  expect((await f.request('student',url,'POST',{questionNo:'1',answerText:'答案',wager:3},s.cookie)).statusCode).toBe(201)
  const judgment={groupId:s.groupId,questionNo:'1',status:'correct',expectedRevision:0,requestId:randomUUID()}
  expect((await f.owner('judgments',judgment,'PUT')).statusCode).toBe(409)
  expect((await f.owner('rounds/close',f.opBody('1',1))).statusCode).toBe(200)
  expect((await f.owner('judgments',judgment,'PUT')).json()).toMatchObject({totalScore:3,delta:3})
  expect((await f.request('student',`/teacher/activities/${f.id}/judgments`,'PUT',judgment,other.cookie)).statusCode).toBe(403)
  await f.owner('rounds/open',f.opBody('2',0))
  expect((await f.owner('end')).statusCode).toBe(200)
  expect((await f.owner('judgments',{...judgment,status:'incorrect',expectedRevision:1,requestId:randomUUID()},'PUT')).json()).toMatchObject({totalScore:-3,delta:-6})
  expect((await f.request('student',url,'POST',{questionNo:'2',answerText:'晚到',wager:1},other.cookie)).statusCode).toBe(409)
 }finally{await f.close()}
})
