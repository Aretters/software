import {test,expect,beforeAll,afterAll} from 'vitest'
import {randomUUID} from 'node:crypto'
import {identityHttp,jar} from '../fixtures/enhancements/identity'
import {registerCourseRoutes} from '../../apps/server/src/http/course-routes'

// 011 T010: course activity access is enforced by the server, not by hidden buttons. Students without a current group,
// students who have left the group, and students of another course must all be refused.
const previousAdmins=process.env.ADMIN_GOOGLE_SUBS
beforeAll(()=>{process.env.ADMIN_GOOGLE_SUBS='sub-admin'})
afterAll(()=>{if(previousAdmins===undefined)delete process.env.ADMIN_GOOGLE_SUBS;else process.env.ADMIN_GOOGLE_SUBS=previousAdmins})

async function setup(){
 const f=await identityHttp(Date.now,app=>registerCourseRoutes(app.entries,app.db))
 const accounts:Record<string,ReturnType<typeof jar>>={}
 const login=async(role:'teacher'|'student',sub:string)=>{const browser=jar();await f.signIn(role,'login',sub,browser);accounts[sub]=browser;return browser}
 const api=(role:'teacher'|'student',sub:string,method:'GET'|'POST'|'DELETE',url:string,body?:object)=>f.send(role,method,url,accounts[sub].header,body)
 const teacherSession=async(sub:string)=>{const r=await api('teacher',sub,'POST','/teacher/account/session',{});accounts[sub].add(r);return r}
 return {f,login,api,teacherSession,accounts}
}

test('students without a current group, after leaving, or from another course cannot reach course activities',async()=>{
 const {f,login,api}=await setup()
 try{
  for(const sub of ['sub-admin','sub-teacher'])await login('teacher',sub)
  for(const sub of ['sub-owner','sub-member','sub-outsider'])await login('student',sub)
  expect((await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})).statusCode).toBe(200)
  const courseA=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'甲課'})).json()
  const courseB=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'乙課'})).json()
  // A student who has never joined a group is refused the course view.
  expect((await api('student','sub-outsider','GET',`/student/courses/${courseA.courseId}`)).statusCode).not.toBe(200)
  // Join course A as a group member.
  const membership=await api('student','sub-member','POST','/student/courses/groups',{courseCode:courseA.code,groupName:'甲組',password:'password-1',create:true})
  expect(membership.statusCode).toBe(200)
  const membershipId=membership.json().membershipId as string
  expect((await api('student','sub-member','GET',`/student/courses/${courseA.courseId}`)).statusCode).toBe(200)
  // The member of course A is refused when they ask for course B.
  expect((await api('student','sub-member','GET',`/student/courses/${courseB.courseId}`)).statusCode).not.toBe(200)
  // After leaving the group, the same course view is refused.
  expect((await api('student','sub-member','POST',`/student/courses/${courseA.courseId}/leave`,{membershipId})).statusCode).toBeLessThan(300)
  expect((await api('student','sub-member','GET',`/student/courses/${courseA.courseId}`)).statusCode).not.toBe(200)
 }finally{await f.close()}
})

// 011 T010: a student who belongs to two courses reaches each of them; leaving one course ends that course's activity
// session at once while the other course stays available.
test('a student in two courses reaches each course, and leaving one ends that activity session only',async()=>{
 const {f,login,api,teacherSession,accounts}=await setup()
 try{
  for(const sub of ['sub-admin','sub-teacher'])await login('teacher',sub)
  await login('student','sub-member')
  expect((await api('teacher','sub-admin','POST','/teacher/account/grant-teacher',{uid:'sub-teacher'})).statusCode).toBe(200)
  const courseA=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'甲課'})).json()
  const courseB=(await api('teacher','sub-teacher','POST','/teacher/courses',{name:'乙課'})).json()
  await teacherSession('sub-teacher')
  const activityA=(await api('teacher','sub-teacher','POST',`/teacher/courses/${courseA.courseId}/activities`,{name:'甲課第一堂',requestId:randomUUID()})).json()
  const joinA=await api('student','sub-member','POST','/student/courses/groups',{courseCode:courseA.code,groupName:'甲組',password:'password-1',create:true})
  expect(joinA.statusCode).toBe(200)
  const membershipA=joinA.json().membershipId as string
  const joinB=await api('student','sub-member','POST','/student/courses/groups',{courseCode:courseB.code,groupName:'乙組',password:'password-2',create:true})
  expect(joinB.statusCode).toBe(200)
  // Legitimate access to each of the two courses.
  expect((await api('student','sub-member','GET',`/student/courses/${courseA.courseId}`)).statusCode).toBe(200)
  expect((await api('student','sub-member','GET',`/student/courses/${courseB.courseId}`)).statusCode).toBe(200)
  // Enter course A's activity, then leave course A: its activity session is refused at once.
  const enter=await api('student','sub-member','POST',`/student/courses/activities/${activityA.activityId}/enter`,{})
  expect(enter.statusCode).toBe(200)
  accounts['sub-member'].add(enter)
  expect((await api('student','sub-member','GET',`/student/activities/${activityA.activityId}/view`)).statusCode).not.toBe(401)
  expect((await api('student','sub-member','POST',`/student/courses/${courseA.courseId}/leave`,{membershipId:membershipA})).statusCode).toBeLessThan(300)
  expect((await api('student','sub-member','GET',`/student/activities/${activityA.activityId}/view`)).statusCode).toBe(401)
  // Course B stays available after leaving course A.
  expect((await api('student','sub-member','GET',`/student/courses/${courseB.courseId}`)).statusCode).toBe(200)
 }finally{await f.close()}
},30000)
