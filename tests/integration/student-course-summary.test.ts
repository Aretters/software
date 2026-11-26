import {test,expect} from 'vitest'
import {summaryFixture} from './fixtures/student-course-summary'

test('[009-ROW4] mixed states, published-only totals, group participation and empty course',async()=>{
 const x=await summaryFixture()
 try{
  expect((await x.detail()).json().mySummary).toMatchObject({publishedTotalScore:0,activities:[]})
  await x.activity('正分',true,true,1,4)
  await x.activity('負分',true,true,-2)
  await x.activity('零分',true,true)
  await x.activity('待公布',true,false,3,4,'unjudged')
  await x.activity('未參加',false)
  const body=(await x.detail()).json(),s=body.mySummary
  expect(s.publishedTotalScore).toBe(3)
  expect(s.provisional).toBe(false)
  expect(s.activities.map((a:any)=>[a.publication,a.totalScore])).toEqual([['not-participated',null],['unpublished',null],['published',0],['published',-2],['published',5]])
  expect(s.activities.map((a:any)=>a.activityId)).toEqual(body.activities.map((a:any)=>a.activityId))
  expect(s.groupId).toBe(x.group.groupId)
  expect(JSON.stringify(s)).not.toContain('private-answer')
 }finally{await x.f.close()}
},30000)
