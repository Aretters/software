import {test,expect} from 'vitest'
import {createHash,randomUUID} from 'node:crypto'
import {closedClassroom} from '../fixtures/enhancements/closed'
import {teachingOperation} from '../../apps/server/src/activity/teaching-engine'
import {teacherProof} from '../../apps/server/src/activity/rules'
import {resultsSnapshot} from '../../apps/server/src/activity/results-resolver'
import {teachingQuery} from '../../apps/server/src/activity/teaching-query'
import {identityHttp,jar} from '../fixtures/enhancements/identity'
import {registerCourseRoutes} from '../../apps/server/src/http/course-routes'

test('[010-UI] final authorization retains TA grading but denies lifecycle; undo remains creator-only',()=>{
 const f=closedClassroom(),db=f.db
 try{
  db.prepare("INSERT INTO google_identity VALUES ('owner-google','google','owner-sub',NULL,1),('ta-google','google','ta-sub',NULL,1)").run()
  db.prepare("INSERT INTO teacher_identity VALUES ('owner','owner-google',1),('other-owner','ta-google',1)").run()
  db.prepare("INSERT INTO course VALUES ('course','ABCDEFGH23','測試課','owner-google','owner',1)").run()
  db.prepare("INSERT INTO course_staff VALUES ('course','ta-google','ta',1)").run()
  db.prepare("UPDATE activity SET course_id='course' WHERE id='fixture'").run()
  const token=createHash('sha256').update('010-test-assistant').digest('hex')
  db.prepare("INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',4000000000000,'other-owner')").run(token)
  const ta={teacher_id:'other-owner',token_hash:token}
  expect(teacherProof(db,'fixture',ta,true).assistant).toBe(true)
  expect(()=>teacherProof(db,'fixture',ta)).toThrow('NOT_FOUND')
  for(const kind of ['start','end','unit-open','unit-close','rules-update','question-save','display-pause','display-release'])expect(()=>teachingOperation(db,kind,{id:'fixture',actor:ta,requestId:randomUUID()})).toThrow('NOT_FOUND')
  expect(resultsSnapshot(db,'fixture','other-owner')).toBeUndefined()
  expect(resultsSnapshot(db,'fixture','owner')).toBeDefined()
  for(const kind of ['questions','progress','judgment-audit','display-status','grading-batches'])expect(()=>teachingQuery(db,kind,{id:'fixture',session:{...ta,role:'teacher'},query:{}})).not.toThrow()
  const batch=teachingOperation(db,'grading-batch',{id:'fixture',actor:ta,questionNo:'1（1）',status:'correct',targets:[{groupId:'A',expectedJudgmentRevision:0}],requestId:randomUUID()}) as {batchId:string}
  const undo={id:'fixture',batchId:batch.batchId,expectedBatchRevision:0,requestId:randomUUID()}
  expect(()=>teachingOperation(db,'grading-undo',{...undo,actor:f.actor})).toThrow('NOT_FOUND')
  expect(()=>teachingOperation(db,'grading-undo',{...undo,actor:ta})).not.toThrow()
  const before=db.prepare('SELECT * FROM activity_rules').all()
  db.prepare("DELETE FROM course_staff WHERE course_id='course'").run()
  expect(()=>teacherProof(db,'fixture',ta,true)).toThrow('NOT_FOUND')
  expect(db.prepare('SELECT * FROM activity_rules').all()).toEqual(before)
 }finally{f.close()}
})

test('[010-UI] real routes retain final owner checks for TA tools in every phase',async()=>{
 const previous=process.env.ADMIN_GOOGLE_SUBS;process.env.ADMIN_GOOGLE_SUBS='sub-ui-admin'
 const f=await identityHttp(Date.now,app=>registerCourseRoutes(app.entries,app.db))
 const accounts:Record<string,ReturnType<typeof jar>>={}
 const api=(sub:string,method:'GET'|'POST',url:string,payload?:object)=>f.send('teacher',method,url,accounts[sub].header,payload)
 try{
  for(const sub of ['sub-ui-admin','sub-ui-owner','sub-ui-ta']){accounts[sub]=jar();await f.signIn('teacher','login',sub,accounts[sub])}
  expect((await api('sub-ui-admin','POST','/teacher/account/grant-teacher',{uid:'sub-ui-owner'})).statusCode).toBe(200)
  const course=(await api('sub-ui-owner','POST','/teacher/courses',{name:'010隔離課程'})).json()
  expect((await api('sub-ui-owner','POST',`/teacher/courses/${course.courseId}/tas`,{uid:'sub-ui-ta'})).statusCode).toBe(200)
  for(const sub of ['sub-ui-owner','sub-ui-ta'])accounts[sub].add(await api(sub,'POST','/teacher/account/session',{}))
  const created=(await api('sub-ui-owner','POST',`/teacher/courses/${course.courseId}/activities`,{name:'010測試',requestId:randomUUID()})).json()
  expect(created.activityId).toBeTruthy()
  const base=`/teacher/activities/${created.activityId}`
  for(const phase of ['prepare','answer','results']){
   await f.db.execute([{sql:'UPDATE activity SET phase=? WHERE id=?',params:[phase,created.activityId]}])
   expect((await api('sub-ui-ta','GET',base+'/view')).statusCode).toBe(200)
   for(const path of ['/results.csv','/ranking','/groups/unknown/report','/groups/unknown/report.csv','/replay?questionNo=1','/clusters?questionNo=1&match=exact']){
    const response=await api('sub-ui-ta','GET',base+path)
    expect(response.statusCode,path).toBeGreaterThanOrEqual(400)
    expect(response.statusCode,path).toBeLessThan(500)
   }
   expect((await api('sub-ui-ta','POST',base+'/end',{})).statusCode).toBe(404)
   expect((await api('sub-ui-admin','GET',base+'/view')).statusCode).toBeGreaterThanOrEqual(400)
  }
 }finally{await f.close();if(previous===undefined)delete process.env.ADMIN_GOOGLE_SUBS;else process.env.ADMIN_GOOGLE_SUBS=previous}
})
