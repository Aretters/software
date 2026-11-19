import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {scoringHttp} from '../fixtures/scoring/http'
test('three judgments synchronize two same-group sessions and teacher within 2s; other-group ETag stays stable',async()=>{
 const f=await scoringHttp(),times:number[]=[]
 try{
  const a=await f.student('甲'),a2=await f.student('甲'),b=await f.student('乙')
  await f.owner('start');await f.owner('rounds/open',f.opBody('1',0))
  await f.request('student',`/student/activities/${f.id}/submissions`,'POST',{questionNo:'1',answerText:'甲答案',wager:3},a.cookie)
  await f.owner('rounds/close',f.opBody('1',1))
  const bview=await f.request('student',`/student/activities/${f.id}/view`,'GET',undefined,b.cookie)
  for(const [i,status] of ['correct','incorrect','correct'].entries()){
   const started=performance.now()
   expect((await f.owner('judgments',{groupId:a.groupId,questionNo:'1',status,expectedRevision:i,requestId:randomUUID()},'PUT')).statusCode).toBe(200)
   const views=await Promise.all([a,a2].map(s=>f.request('student',`/student/activities/${f.id}/view`,'GET',undefined,s.cookie)))
   const teacher=await f.req(`/teacher/activities/${f.id}/view`,undefined,f.teacher.cookie)
   const expected=status==='correct'?3:-3
   expect(views.map(r=>r.json().totalScore)).toEqual([expected,expected])
   expect(teacher.json().groups.find((g:{id:string})=>g.id===a.groupId).totalScore).toBe(expected)
   times.push(performance.now()-started);expect(times.at(-1)).toBeLessThan(2000)
   const unchanged=await f.request('student',`/student/activities/${f.id}/view`,'GET',undefined,b.cookie,String(bview.headers.etag))
   expect(unchanged.statusCode).toBe(304);expect(Number(unchanged.headers['x-server-time'])).toBeGreaterThan(0)
  }
  expect((await f.request('student','/student/session','GET',undefined,a2.cookie)).json().groupId).toBe(a.groupId)
 }finally{await f.close()}
})
