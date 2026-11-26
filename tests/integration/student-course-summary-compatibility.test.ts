import {randomUUID} from 'node:crypto'
import {test,expect} from 'vitest'
import {summaryFixture} from './fixtures/student-course-summary'
test('[009-ROW4] teacher response unchanged and stored historical policies are not upgraded',async()=>{
 const x=await summaryFixture()
 try{
  await x.f.db.execute([{sql:'UPDATE activity SET course_id=? WHERE id=?',params:[x.course.courseId,x.f.id]}])
  for(const [mode,profile] of [['legacy','base'],['scoring-priority','extended']] as const){
   const id=randomUUID();await x.f.db.execute([{sql:'INSERT INTO activity(id,activity_code,owner_teacher_id,course_id,mode,bonus_profile) SELECT ?,?,owner_teacher_id,course_id,?,? FROM activity WHERE id=?',params:[id,mode==='legacy'?'700001':'700002',mode,profile,x.f.id]}])
  }
  await x.activity('第2版',false)
  const beforeActivity=await x.f.db.execute([{sql:'SELECT id,phase,mode,bonus_profile FROM activity WHERE course_id=? ORDER BY id',params:[x.course.courseId],mode:'all'}])
  const [before]=await x.f.db.execute([{sql:'SELECT * FROM activity_rules WHERE activity_id=?',params:[x.f.id],mode:'get'}])
  const detail=(await x.detail()).json();expect(detail.mySummary.activities[0].publication).toBe('not-participated')
  const [after]=await x.f.db.execute([{sql:'SELECT * FROM activity_rules WHERE activity_id=?',params:[x.f.id],mode:'get'}]);expect(after).toEqual(before);expect(await x.f.db.execute([{sql:'SELECT id,phase,mode,bonus_profile FROM activity WHERE course_id=? ORDER BY id',params:[x.course.courseId],mode:'all'}])).toEqual(beforeActivity)
  expect((await x.f.send('teacher','GET',`/teacher/courses/${x.course.courseId}`,x.teacher.header)).json().mySummary).toBeUndefined()
 }finally{await x.f.close()}
},30000)
