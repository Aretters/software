import {test,expect} from 'vitest'
import {summaryFixture} from './fixtures/student-course-summary'
test('[009-ROW4] current membership, spoofed group, same-name courses and leave/rejoin',async()=>{
 const x=await summaryFixture()
 try{
  expect((await x.detail('')).statusCode).toBe(401)
  await x.activity('原組',true,true,1,4)
  const original=(await x.detail()).json().mySummary
  expect((await x.detail(undefined,'?groupId=stolen&membershipId=stolen&role=teacher')).json().mySummary).toEqual(original)
  const other=(await x.f.send('teacher','POST','/teacher/courses',x.teacher.header,{name:'其他課'})).json()
  expect((await x.f.send('student','GET',`/student/courses/${other.courseId}`,x.student.header)).statusCode).toBe(404)
  await x.f.send('student','POST','/student/courses/groups',x.student.header,{courseCode:other.code,groupName:'甲組',password:'fixture-password',create:true})
  expect((await x.f.send('student','GET',`/student/courses/${other.courseId}`,x.student.header)).json().mySummary.publishedTotalScore).toBe(0)
  await x.f.send('student','POST',`/student/courses/${x.course.courseId}/leave`,x.student.header,{membershipId:x.group.membershipId})
  expect((await x.detail()).statusCode).toBe(404)
  await x.f.send('student','POST','/student/courses/groups',x.student.header,{courseCode:x.course.code,groupName:'新組',password:'fixture-password',create:true})
  expect((await x.detail()).json().mySummary).toMatchObject({publishedTotalScore:0,activities:[{participated:false}]})
  expect((await x.detail(x.mate.header)).json().mySummary.publishedTotalScore).toBe(5)
  await x.f.db.execute([{sql:'UPDATE history_session SET expires_at=1'}])
  expect((await x.detail()).statusCode).toBe(401)
 }finally{await x.f.close()}
},30000)
