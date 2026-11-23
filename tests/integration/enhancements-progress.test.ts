import {test,expect} from 'vitest'
import {gradingHttp} from '../fixtures/enhancements/grading'
import {classroomHttp} from '../fixtures/enhancements/http'
import {randomUUID} from 'node:crypto'

test('teacher progress filters children in receipt order, counts late groups, and does not mutate unit state',async()=>{
 const f=await gradingHttp(false)
 try{
  const [before]=await f.db.execute([{sql:'SELECT * FROM question_unit WHERE activity_id=?',params:[f.id],mode:'all'}])
  const first=(await f.req(f.base+'/progress',undefined,f.owner.cookie)).json()
  expect(first).toMatchObject({selectedQuestion:'1（1）',groupCount:5,submittedGroupCount:5});expect(first.answers.map((a:{groupName:string})=>a.groupName)).toEqual(['A','B','C','D','E'])
  const second=(await f.req(f.base+'/progress?questionNo='+encodeURIComponent('1（2）'),undefined,f.owner.cookie)).json()
  expect(second.answers.map((a:{receiptSeq:number})=>a.receiptSeq)).toEqual([2,4,6,8,10])
  expect((await f.join('Late')).statusCode).toBe(201)
  expect((await f.req(f.base+'/progress',undefined,f.owner.cookie)).json()).toMatchObject({groupCount:6,submittedGroupCount:5})
  expect((await f.req(f.base+'/progress?questionNo=99',undefined,f.owner.cookie)).statusCode).toBe(400)
  expect((await f.req(f.base+'/progress',undefined,f.other.cookie)).statusCode).toBe(404)
  expect((await f.req(`/student/activities/${f.id}/progress`,undefined,f.groups[0].cookie,'student')).statusCode).toBe(404)
  const [after]=await f.db.execute([{sql:'SELECT * FROM question_unit WHERE activity_id=?',params:[f.id],mode:'all'}]);expect(after).toEqual(before)
 }finally{await f.close()}
},15000)

test('all-mode progress defaults to first open child, reports explicit zero counts and refuses absent question data',async()=>{
 const f=await classroomHttp(),base=`/teacher/activities/${f.id}`
 try{
  expect((await f.req(base+'/progress',undefined,f.owner.cookie)).statusCode).toBe(400)
  await f.put(base+'/rules',{openingMode:'all',priorityPolicy:'none',publicScoresEnabled:false,liveSheetEnabled:false,expectedRevision:0,requestId:randomUUID()})
  for(const [ordinal,questionNo] of ['1','2'].entries())await f.addQuestion({questionNo,unitId:questionNo,ordinal,kind:'short',content:'題目'})
  expect((await f.req(base+'/start',{},f.owner.cookie)).statusCode).toBe(200)
  expect((await f.req(base+'/progress',undefined,f.owner.cookie)).json()).toEqual({selectedQuestion:'1',groupCount:0,submittedGroupCount:0,answers:[]})
  await f.req(base+'/progress?questionNo=2',undefined,f.owner.cookie)
  const v=(await f.req(base+'/view',undefined,f.owner.cookie)).json();expect(v.units.map((u:{status:string})=>u.status)).toEqual(['open','open'])
 }finally{await f.close()}
})
