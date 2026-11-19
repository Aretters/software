import {test,expect,vi} from 'vitest'
import {randomUUID} from 'node:crypto'
import {scoringHttp} from '../fixtures/scoring/http'
test('four-question HTTP flow shares priority and final end shuts every submit path',async()=>{
 const f=await scoringHttp()
 try{
  const a=await f.student('甲'),a2=await f.student('甲'),a3=await f.student('甲'),a4=await f.student('甲'),b=await f.student('乙'),c=await f.student('丙')
  const members=[a,a2,a3]
  await f.owner('start')
  for(let q=1;q<=3;q++){
   f.setTime(q*10000);await f.owner('rounds/open',f.opBody(String(q),0))
   const res=await f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:String(q),answerText:'甲',wager:1},members[q-1].cookie)
   expect(res.statusCode).toBe(201)
   await f.owner('rounds/close',f.opBody(String(q),1))
  }
  f.setTime(40000);expect((await f.owner('rounds/open',f.opBody('4',0))).json().priorityUntil).toBe(43000)
  const view=await f.request('student',`/student/activities/${f.id}/view`,'GET',undefined,b.cookie);expect(view.json().currentRound.eligible).toBe(true)
  const non=await f.req(`/teacher/activities/${f.id}/view`,undefined,f.teacher.cookie)
  expect(non.json().rounds.at(-1).eligibleGroups.sort()).toEqual([b.groupId,c.groupId].sort())
  expect((await f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:'4',answerText:'甲',wager:1},a4.cookie)).statusCode).toBe(409)
  f.setTime(42999)
  expect((await f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:'4',answerText:'乙',wager:2},b.cookie)).statusCode).toBe(201)
  f.setTime(43000)
  expect((await f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:'4',answerText:'甲',wager:1},a4.cookie)).statusCode).toBe(201)
  await f.owner('end')
  expect((await f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:'4',answerText:'丙',wager:2},c.cookie)).statusCode).toBe(409)
  expect((await f.owner('judgments',{groupId:b.groupId,questionNo:'4',status:'correct',expectedRevision:0,requestId:randomUUID()},'PUT')).json().totalScore).toBe(2)
 }finally{await f.close()}
})

test('time captured before FIFO waiting is not replaced by processing time',async()=>{
 const f=await scoringHttp();let release!:()=>void
 const gate=new Promise<void>(r=>release=r)
 try{
  const a=await f.student('甲'),b=await f.student('乙')
  await f.owner('start');await f.db.execute([{sql:'UPDATE priority_state SET miss_streak=3 WHERE group_id=?',params:[b.groupId]}])
  f.setTime(10000);await f.owner('rounds/open',f.opBody('1',0))
  const blocked=f.queue.enqueue('teacher',async()=>gate)
  const probe=vi.spyOn(f.queue,'enqueue')
  f.setTime(12999)
  const pending=f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:'1',answerText:'甲',wager:1},a.cookie)
  await vi.waitFor(()=>expect(probe.mock.calls.some(call=>call[0]==='student')).toBe(true))
  f.setTime(13000);release();await blocked
  expect((await pending).json().code).toBe('PRIORITY_WAIT')
  expect((await f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:'1',answerText:'甲',wager:1},a.cookie)).statusCode).toBe(201)
  probe.mockRestore()
 }finally{release?.();await f.close()}
})
