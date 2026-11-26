import {randomUUID} from 'node:crypto'
import {test,expect,vi} from 'vitest'
import {summaryFixture} from './fixtures/student-course-summary'
test('[009-ROW4] published rejudge and undo refresh consistently without writes',async()=>{
 const x=await summaryFixture()
 try{
  const id=await x.activity('改判',true,true,1,4,'earlier-pending')
  expect((await x.detail()).json().mySummary).toMatchObject({publishedTotalScore:5,provisional:true})
  await x.f.db.execute([{sql:'UPDATE score_component_state SET wager_score=-1,speed_score=0,provisional_reason=NULL WHERE activity_id=?',params:[id]}])
  expect((await x.detail()).json().mySummary).toMatchObject({publishedTotalScore:-1,provisional:false})
  await x.f.db.execute([{sql:'UPDATE score_component_state SET wager_score=1,speed_score=4 WHERE activity_id=?',params:[id]}])
  const snapshot=async()=>JSON.stringify(await x.f.db.execute([{sql:'SELECT * FROM score_component_state',mode:'all'},{sql:'SELECT * FROM submission',mode:'all'},{sql:'SELECT * FROM published_unit_state',mode:'all'},{sql:'SELECT * FROM export_attempt',mode:'all'}]))
  const external=vi.spyOn(globalThis,'fetch');const before=await snapshot();expect((await x.detail()).json().mySummary.publishedTotalScore).toBe(5);await x.detail();expect(await snapshot()).toBe(before);expect(external).not.toHaveBeenCalled();external.mockRestore()
  expect((await x.f.send('teacher','DELETE',`/teacher/activities/${id}`,x.teacher.header,{confirmed:true,requestId:randomUUID()})).statusCode).toBe(200)
  expect((await x.detail()).json().mySummary).toMatchObject({publishedTotalScore:0,activities:[]})
  expect((await x.f.send('teacher','DELETE',`/teacher/courses/${x.course.courseId}`,x.teacher.header,{confirmed:true})).statusCode).toBe(200)
  expect((await x.detail()).statusCode).toBe(404)
 }finally{await x.f.close()}
},30000)
