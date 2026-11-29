import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomUUID} from 'node:crypto'
import {identityHttp,jar} from '../fixtures/enhancements/identity'
import {registerCourseRoutes} from '../../apps/server/src/http/course-routes'

const previousAdmins=process.env.ADMIN_GOOGLE_SUBS
beforeAll(()=>{process.env.ADMIN_GOOGLE_SUBS='sub-admin, sub-admin2'})
afterAll(()=>{if(previousAdmins===undefined)delete process.env.ADMIN_GOOGLE_SUBS;else process.env.ADMIN_GOOGLE_SUBS=previousAdmins})

async function setup(){
 const f=await identityHttp(Date.now,app=>registerCourseRoutes(app.entries,app.db))
 const accounts:Record<string,ReturnType<typeof jar>>={}
 const login=async(role:'teacher'|'student',sub:string)=>{const browser=jar();await f.signIn(role,'login',sub,browser);accounts[sub]=browser;return browser}
 const api=(role:'teacher'|'student',sub:string,method:'GET'|'POST'|'DELETE',url:string,body?:object)=>f.send(role,method,url,accounts[sub].header,body)
 const teacherSession=async(sub:string)=>{const r=await api('teacher',sub,'POST','/teacher/account/session',{});accounts[sub].add(r);return r}
 return {f,login,api,teacherSession,accounts}
}

test('admins grant teacher status by account UID; teachers create courses; students form fixed course groups with a password',async()=>{
 const {f,login,api}=await setup()
 try{
  for(const sub of ['sub-admin','sub-admin2','sub-teacher'])await login('teacher',sub)
  for(const sub of ['sub-s1','sub-s2'])await login('student',sub)
  expect((await api('teacher','sub-admin','GET','/teacher/account')).json()).toMatchObject({uid:'sub-admin',admin:true,teacher:false})
  expect((await api('teacher','sub-admin2','GET','/teacher/account')).json().admin).toBe(true)
  const teacherHome=(await api('teacher','sub-teacher','GET','/teacher/account')).json()
  expect(teacherHome).toMatchObject({admin:false,teacher:false})
  expect(JSON.stringify(teacherHome)).not.toContain('sub-admin')
  expect((await api('teacher','sub-teacher','POST','/teacher/courses',{name:'自然課'})).statusCode).toBe(403)
  expect((await api('teacher','sub-teacher','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})).statusCode).toBe(403)
  expect((await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-nobody'})).statusCode).toBe(404)
  expect((await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})).statusCode).toBe(200)
  const course=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'自然課'})).json()
  expect(course.code).toMatch(/^[A-Z2-9]{10}$/)
  // Students: create, wrong password, join, one group per course.
  expect((await api('student','sub-s1','POST','/student/courses/groups',{courseCode:course.code.toLowerCase(),groupName:'甲組',password:'password-1',create:true})).statusCode).toBe(200)
  expect((await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:' 甲組 ',password:'wrong-pass',create:false})).json().code).toBe('GROUP_PASSWORD_INCORRECT')
  expect((await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'short',create:false})).statusCode).toBe(400)
  const joined=(await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'password-1',create:false})).json()
  expect(joined.groupName).toBe('甲組')
  expect((await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:'乙組',password:'password-2',create:true})).json().code).toBe('ALREADY_IN_GROUP')
  expect((await api('student','sub-s1','GET','/student/account')).json().groups).toEqual([expect.objectContaining({courseName:'自然課',groupName:'甲組'})])
  // Leaving keeps the group; the account can then join another group.
  expect((await api('student','sub-s2','POST',`/student/courses/${course.courseId}/leave`,{membershipId:joined.membershipId})).statusCode).toBe(200)
  expect((await api('student','sub-s2','POST',`/student/courses/${course.courseId}/leave`,{membershipId:joined.membershipId})).statusCode).toBe(404)
  expect((await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:'乙組',password:'password-2',create:true})).statusCode).toBe(200)
 }finally{await f.close()}
},30000)

test('course activities: Google members enter without a group password, submissions record the account, assistants grade but cannot manage, the course leaderboard sums activities',async()=>{
 const {f,login,api,teacherSession,accounts}=await setup()
 try{
  for(const sub of ['sub-admin','sub-teacher','sub-ta'])await login('teacher',sub)
  for(const sub of ['sub-s1','sub-s2','sub-s3'])await login('student',sub)
  await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})
  const course=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'自然課'})).json()
  await teacherSession('sub-teacher')
  const activity=(await api('teacher','sub-teacher','POST',`/teacher/courses/${course.courseId}/activities`,{name:'第一堂',requestId:randomUUID()})).json()
  expect(activity).toMatchObject({rulesEdition:2,courseId:course.courseId})
  const base=`/teacher/activities/${activity.activityId}`,teacherCookie=accounts['sub-teacher'].header
  const [a]=await f.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[activity.activityId],mode:'get'}])
  expect((await f.send('teacher','POST',base+'/questions',teacherCookie,{questionNo:'1',unitId:'1',ordinal:0,content:'題目',kind:'short',expectedRevision:a.revision,requestId:randomUUID()})).statusCode).toBe(201)
  await api('student','sub-s1','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'password-1',create:true})
  await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'password-1',create:false})
  await api('student','sub-s3','POST','/student/courses/groups',{courseCode:course.code,groupName:'乙組',password:'password-2',create:true})
  // The activity code route is closed for course activities.
  const viaCode=await f.req('/student/activities/join',{activityCode:activity.activityCode,groupName:'甲組',groupPassword:'password-1',confirmCreate:true},undefined,'student')
  expect(viaCode.json().code).toBe('COURSE_LOGIN_REQUIRED')
  const enter=async(sub:string)=>{const r=await api('student',sub,'POST',`/student/courses/activities/${activity.activityId}/enter`,{});accounts[sub].add(r);return r.json()}
  const e1=await enter('sub-s1'),e2=await enter('sub-s2'),e3=await enter('sub-s3')
  expect(e1.groupId).toBe(e2.groupId)
  expect(e3.groupId).not.toBe(e1.groupId)
  await f.send('teacher','POST',base+'/start',teacherCookie,{})
  const [u]=await f.db.execute<[{revision:number}]>([{sql:"SELECT revision FROM question_unit WHERE activity_id=? AND id='1'",params:[activity.activityId],mode:'get'}])
  void u // all-at-once by default: start already opened unit 1
  expect((await f.send('student','POST',`/student/activities/${activity.activityId}/batches`,accounts['sub-s2'].header,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',answerText:'氧氣',wager:3}]})).statusCode).toBe(200)
  const progress=(await f.send('teacher','GET',base+'/progress',teacherCookie)).json()
  expect(progress.answers[0]).toMatchObject({groupName:'甲組',submittedBy:'測試 sub-s2'})
  // Teaching assistant: added by UID, judges, cannot start/end, cannot create activities.
  expect((await api('teacher','sub-teacher','POST',`/teacher/courses/${course.courseId}/tas`,{uid:'sub-ta'})).statusCode).toBe(200)
  expect((await api('teacher','sub-ta','GET','/teacher/account')).json().courses).toEqual([expect.objectContaining({courseId:course.courseId,role:'ta'})])
  expect((await teacherSession('sub-ta')).statusCode).toBe(200)
  const taCookie=accounts['sub-ta'].header
  const [u2]=await f.db.execute<[{revision:number}]>([{sql:"SELECT revision FROM question_unit WHERE activity_id=? AND id='1'",params:[activity.activityId],mode:'get'}])
  expect((await f.send('teacher','POST',base+'/units/close',taCookie,{unitId:'1',expectedRevision:u2.revision,requestId:randomUUID()})).statusCode).toBe(404)
  expect((await f.send('teacher','POST',base+'/end',teacherCookie,{})).statusCode).toBe(200)
  const taView=(await f.send('teacher','GET',base+'/view',taCookie)).json()

  expect(taView.viewerRole).toBe('assistant')
  expect(taView.phase).toBe('results')
  const judge=await f.entries.teacher.inject({method:'PUT',url:base+'/judgments',payload:{groupId:e1.groupId,questionNo:'1',status:'correct',expectedRevision:0,requestId:randomUUID()},headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173',cookie:taCookie}})
  expect(judge.statusCode).toBe(200)
  expect((await f.send('teacher','GET',base+'/judgment-audit',teacherCookie)).json().items[0]).toMatchObject({groupName:'甲組',status:'correct',actorRole:'ta'})
  expect((await f.send('teacher','POST','/teacher/activities',taCookie,{name:'助教自建',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2})).statusCode).toBe(403)
  const taDelete=await f.entries.teacher.inject({method:'DELETE',url:base,payload:{requestId:randomUUID(),confirmed:true},headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173',cookie:taCookie}})
  expect(taDelete.statusCode).toBe(404)
  // Course leaderboard: every group listed, published scores summed (3 wager + 4 speed).
  const detail=(await api('student','sub-s3','GET',`/student/courses/${course.courseId}`)).json()
  expect(detail.leaderboard.map((r:{groupName:string;totalScore:number;rank:number})=>[r.rank,r.groupName,r.totalScore])).toEqual([[1,'甲組',7],[2,'乙組',0]])
  expect(detail.myGroup.groupName).toBe('乙組')
  expect(detail.groups).toBeUndefined()
  // OpenSpec parity: teaching accounts (the assistant, the administrator) that also join a group as students cannot read the course leaderboard.
  // The assistant of this course joins another course as a student; the administrator joins this one.
  const other=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'數學課'})).json()
  for(const [sub,target,group] of [['sub-ta',other,'丙組'],['sub-admin',course,'丁組']] as const){
   await login('student',sub)
   expect((await api('student',sub,'POST','/student/courses/groups',{courseCode:target.code,groupName:group,password:'password-9',create:true})).statusCode).toBe(200)
   const hidden=await api('student',sub,'GET',`/student/courses/${target.courseId}`)
   expect(hidden.statusCode).toBe(200)
   expect(hidden.json()).toMatchObject({role:'student',leaderboard:null,myGroup:{groupName:group}})
  }
  // An ordinary student still sees the board, now including the administrator's group with zero points.
  expect((await api('student','sub-s3','GET',`/student/courses/${course.courseId}`)).json().leaderboard).toHaveLength(3)
  // Leaving revokes the course activity session immediately.
  const s2=(await api('student','sub-s2','GET','/student/account')).json().groups[0]
  await api('student','sub-s2','POST',`/student/courses/${course.courseId}/leave`,{membershipId:s2.membershipId})
  expect((await f.send('student','GET',`/student/activities/${activity.activityId}/view`,accounts['sub-s2'].header)).statusCode).toBe(401)
 }finally{await f.close()}
},30000)

test('course owner resets a group password and deletes the course with every activity',async()=>{
 const {f,login,api,teacherSession,accounts}=await setup()
 try{
  for(const sub of ['sub-admin','sub-teacher'])await login('teacher',sub)
  for(const sub of ['sub-s1','sub-s2'])await login('student',sub)
  await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})
  const course=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'自然課'})).json()
  await teacherSession('sub-teacher')
  const activity=(await api('teacher','sub-teacher','POST',`/teacher/courses/${course.courseId}/activities`,{name:'第一堂',requestId:randomUUID()})).json()
  await api('student','sub-s1','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'password-1',create:true})
  const group=(await api('teacher','sub-teacher','GET',`/teacher/courses/${course.courseId}`)).json().groups[0]
  expect(group).toMatchObject({name:'甲組',memberCount:1})
  expect((await api('teacher','sub-teacher','POST',`/teacher/courses/${course.courseId}/groups/${group.id}/password`,{password:'new-password'})).statusCode).toBe(200)
  expect((await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'password-1',create:false})).statusCode).toBe(403)
  expect((await api('student','sub-s2','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'new-password',create:false})).statusCode).toBe(200)
  // The existing member keeps access without the new password.
  expect((await api('student','sub-s1','GET',`/student/courses/${course.courseId}`)).statusCode).toBe(200)
  expect((await api('teacher','sub-teacher','DELETE',`/teacher/courses/${course.courseId}`,{confirmed:false})).json().code).toBe('CONFIRM_REQUIRED')
  expect((await api('teacher','sub-teacher','DELETE',`/teacher/courses/${course.courseId}`,{confirmed:true})).statusCode).toBe(200)
  expect((await api('student','sub-s1','GET',`/student/courses/${course.courseId}`)).statusCode).toBe(404)
  const [left]=await f.db.execute<[{n:number}]>([{sql:'SELECT (SELECT COUNT(*) FROM activity WHERE id=?)+(SELECT COUNT(*) FROM course_group)+(SELECT COUNT(*) FROM course_membership) AS n',params:[activity.activityId],mode:'get'}])
  expect(left.n).toBe(0)
  expect((await api('student','sub-s1','GET','/student/account')).json().groups).toEqual([])
  void accounts
 }finally{await f.close()}
},30000)


test('007 course creation scope, old wrapper replay and current grant checks',async()=>{
 const {f,login,api,teacherSession,accounts}=await setup()
 try{
  await login('teacher','sub-admin');await login('teacher','sub-teacher')
  await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})
  await teacherSession('sub-teacher')
  const a=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'course A'})).json()
  const b=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'course B'})).json()
  const requestId=randomUUID(),body={name:'class',requestId},url=`/teacher/courses/${a.courseId}/activities`
  const made=await api('teacher','sub-teacher','POST',url,body)
  expect(made.statusCode,made.body).toBe(200);expect(made.json()).toMatchObject({courseId:a.courseId,rulesEdition:2})
  for(let n=0;n<10;n++)expect((await api('teacher','sub-teacher','POST',url,body)).json().activityId).toBe(made.json().activityId)
  expect((await api('teacher','sub-teacher','POST',`/teacher/courses/${b.courseId}/activities`,body)).statusCode).toBe(409)
  expect((await f.send('teacher','POST','/teacher/activities',accounts['sub-teacher'].header,body)).statusCode).toBe(409)
  const {seedHistoricalActivity}=await import('../fixtures/activity-history')
  const oldBody={name:'old course',requestId:randomUUID()}
  const old=await seedHistoricalActivity(f.db,accounts['sub-teacher'].header,{...oldBody,rulesVersion:'classroom-v1',rulesEdition:2},a.courseId)
  const replay=await api('teacher','sub-teacher','POST',url,oldBody)
  expect(replay.statusCode,replay.body).toBe(200);expect(replay.json()).toMatchObject({activityId:old.activityId,rulesEdition:2,courseId:a.courseId})
  for(const openingMode of ['sequential','all']){
   const next=(await api('teacher','sub-teacher','POST',url,{name:'mode '+openingMode,requestId:randomUUID()})).json()
   const configured=await f.send('teacher','PUT',`/teacher/activities/${next.activityId}/rules`,accounts['sub-teacher'].header,{openingMode,priorityPolicy:openingMode==='all'?'none':'lowest-current',publicScoresEnabled:true,liveSheetEnabled:false,requestId:randomUUID(),expectedRevision:0})
   expect(configured.statusCode,configured.body).toBe(200)
   const [saved]=await f.db.execute<[{rules_edition:number;opening_mode:string}]>([{sql:'SELECT rules_edition,opening_mode FROM activity_rules WHERE activity_id=?',params:[next.activityId],mode:'get'}])
   expect(saved).toEqual({rules_edition:2,opening_mode:openingMode})
  }
  await f.db.execute([{sql:"DELETE FROM teacher_grant WHERE identity_id=(SELECT id FROM google_identity WHERE sub='sub-teacher')"}])
  expect((await api('teacher','sub-teacher','POST',url,body)).statusCode).toBe(403)
 }finally{await f.close()}
},30000)

// 011 T005: a student without a current group cannot enter a course activity or get in through the results page,
// and a member's re-entry after a reload returns the original course group.
test('students without a group cannot enter a course activity; a member re-enters with the original group',async()=>{
 const {f,login,api,teacherSession,accounts}=await setup()
 try{
  for(const sub of ['sub-admin','sub-teacher'])await login('teacher',sub)
  for(const sub of ['sub-member','sub-new'])await login('student',sub)
  expect((await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})).statusCode).toBe(200)
  const course=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'自然課'})).json()
  await teacherSession('sub-teacher')
  const activity=(await api('teacher','sub-teacher','POST',`/teacher/courses/${course.courseId}/activities`,{name:'第一堂',requestId:randomUUID()})).json()
  expect((await api('student','sub-member','POST','/student/courses/groups',{courseCode:course.code,groupName:'甲組',password:'password-1',create:true})).statusCode).toBe(200)
  // The first entry and a reload after it return the same group the member joined.
  const first=await api('student','sub-member','POST',`/student/courses/activities/${activity.activityId}/enter`,{})
  expect(first.statusCode).toBe(200)
  accounts['sub-member'].add(first)
  const again=await api('student','sub-member','POST',`/student/courses/activities/${activity.activityId}/enter`,{})
  expect(again.statusCode).toBe(200)
  expect(again.json().groupId).toBe(first.json().groupId)
  // A student with no group cannot enter the activity, cannot view the course, and gets no group through the code route.
  expect((await api('student','sub-new','POST',`/student/courses/activities/${activity.activityId}/enter`,{})).statusCode).not.toBe(200)
  expect((await api('student','sub-new','GET',`/student/courses/${course.courseId}`)).statusCode).not.toBe(200)
  const viaCode=await f.req('/student/activities/join',{activityCode:activity.activityCode,groupName:'甲組',groupPassword:'password-1',confirmCreate:true},undefined,'student')
  expect(viaCode.statusCode).not.toBe(200)
 }finally{await f.close()}
},30000)
