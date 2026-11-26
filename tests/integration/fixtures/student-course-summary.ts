import {randomUUID} from 'node:crypto'
import {identityHttp,jar} from '../../fixtures/enhancements/identity'
import {registerCourseRoutes} from '../../../apps/server/src/http/course-routes'

export async function summaryFixture(){
 const f=await identityHttp(Date.now,app=>registerCourseRoutes(app.entries,app.db))
 const teacher=jar(),student=jar(),mate=jar()
 await f.signIn('teacher','login','sub-summary-owner',teacher)
 await f.signIn('student','login','sub-summary-student',student)
 await f.signIn('student','login','sub-summary-mate',mate)
 await f.db.execute([{sql:"INSERT INTO teacher_grant SELECT id,'fixture',1 FROM google_identity WHERE sub='sub-summary-owner'"}])
 const course=(await f.send('teacher','POST','/teacher/courses',teacher.header,{name:'摘要課程'})).json()
 teacher.add(await f.send('teacher','POST','/teacher/account/session',teacher.header,{}))
 const group=(await f.send('student','POST','/student/courses/groups',student.header,{courseCode:course.code,groupName:'甲組',password:'fixture-password',create:true})).json()
 await f.send('student','POST','/student/courses/groups',mate.header,{courseCode:course.code,groupName:'甲組',password:'fixture-password',create:false})
 const detail=(cookie=student.header,suffix='')=>f.send('student','GET',`/student/courses/${course.courseId}${suffix}`,cookie)
 async function activity(name:string,participated=true,published=false,wager?:number,speed=0,provisional:string|null=null){
  const a=(await f.send('teacher','POST',`/teacher/courses/${course.courseId}/activities`,teacher.header,{name,requestId:randomUUID()})).json()
  const id=a.activityId as string
  await f.db.execute([
   {sql:"INSERT INTO question(activity_id,question_no,main_no) VALUES (?,'1','1')",params:[id]},
   {sql:"INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES (?,'1','single','1',0)",params:[id]},
   {sql:"INSERT INTO unit_membership(activity_id,unit_id,question_no,ordinal) VALUES (?,'1','1',0)",params:[id]},
  ])
  if(participated)await f.send('student','POST',`/student/courses/activities/${id}/enter`,mate.header,{})
  if(wager!==undefined){
   await f.db.execute([{sql:"UPDATE activity SET phase='answer' WHERE id=?",params:[id]},
    {sql:"INSERT INTO submission(activity_id,group_id,question_no,answer_text,received_at,receipt_seq,wager) VALUES (?,?,'1','private-answer',1,1,0)",params:[id,group.groupId]},
    {sql:"INSERT INTO score_component_state(activity_id,group_id,question_no,wager_score,speed_score,provisional_reason) VALUES (?,?,'1',?,?,?)",params:[id,group.groupId,wager,speed,provisional]}])
  }
  if(published)await f.db.execute([{sql:"INSERT INTO published_unit_state VALUES (?,'1',1,1)",params:[id]}])
  return id
 }
 return {f,teacher,student,mate,course,group,detail,activity}
}
