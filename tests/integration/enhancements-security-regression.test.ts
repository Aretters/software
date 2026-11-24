import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,choice,options} from '../fixtures/enhancements/flow'
import {identityHttp,jar} from '../fixtures/enhancements/identity'
import {registerIdentityRoutes,registerIdentityCallback} from '../../apps/server/src/http/identity-routes'
import {IdentityFlow} from '../../apps/server/src/identity/oidc'
import {fakeVerifier} from '../fixtures/enhancements/identity'

test('no open-unit answer key, auto result or hidden score reaches any student, public or history projection',async()=>{
 let flows:{teacher:IdentityFlow;student:IdentityFlow}|undefined
 const f=await classroomFlow({questions:[{questionNo:'1',kind:'single-choice',options,correctOptionId:'c'}],groups:['A','B'],publicScores:true},app=>{
  flows={teacher:new IdentityFlow({clientId:'c',clientSecret:'s',redirectUri:'http://127.0.0.1:4173/oauth/identity/callback'},fakeVerifier),student:new IdentityFlow({clientId:'c',clientSecret:'s',redirectUri:'http://127.0.0.1:4174/oauth/identity/callback'},fakeVerifier)}
  registerIdentityRoutes(app.entries,app.db,flows);registerIdentityCallback(app.entries.student,app.db,flows)
 })
 try{
  await f.start();await f.openUnit('1')
  await f.submit('A','1',[choice('1','c',3)])
  const browser=jar(f.groups.get('A')!.cookie)
  await f.db.execute([{sql:"INSERT INTO google_identity(id,sub,created_at) VALUES ('ident','sub-x',1)"},{sql:'INSERT INTO identity_membership VALUES (?,?,?,?,1,1,NULL)',params:[randomUUID(),'ident',f.id,f.groups.get('A')!.id]},{sql:"INSERT INTO history_session VALUES ('0000000000000000000000000000000000000000000000000000000000000001','ident','student',9999999999999,NULL)"}],true)
  const responses=[
   await f.req(`/student/activities/${f.id}/view`,undefined,browser.header,'student'),
   await f.req(`/student/activities/${f.id}/questions`,undefined,browser.header,'student'),
   await f.req(`/student/activities/${f.id}/leaderboard`,undefined,f.groups.get('B')!.cookie,'student'),
   await f.req(`/student/activities/${f.id}/ranking`,undefined,browser.header,'student'),
   await f.req(`/student/activities/${f.id}/report`,undefined,browser.header,'student'),
  ]
  for(const r of responses)expect(r.body).not.toMatch(/correctOptionId|"status":"(?:correct|incorrect)"|wagerScore":3|speedScore":4/)
  // Cache headers keep private data out of shared caches (the view uses private revalidation for ETag polling).
  expect(responses[0].headers['cache-control']).toContain('private')
 }finally{await f.close()}
},20000)

test('secrets stay out of storage and responses: passwords are scrypt hashes, sessions are token hashes, Google identities keep only sub',async()=>{
 const f=await identityHttp()
 try{
  await f.addQuestion({questionNo:'1',unitId:'1',ordinal:0,content:'題',kind:'short'})
  const joined=await f.join('A','very-secret-group-pw')
  const browser=jar(f.responseCookie(joined))
  await f.signIn('student','group-bind','sub-secret',browser)
  const dump=JSON.stringify((await f.db.execute<[unknown[],unknown[],unknown[],unknown[]]>([{sql:'SELECT * FROM group_credential',mode:'all'},{sql:'SELECT * FROM session',mode:'all'},{sql:'SELECT * FROM history_session',mode:'all'},{sql:'SELECT * FROM operation_receipt',mode:'all'}])))
  expect(dump).not.toContain('very-secret-group-pw')
  expect(dump).not.toContain(browser.value('buzzer_student')!)
  expect(dump).not.toContain(browser.value('buzzer_history_student')!)
  const [columns]=await f.db.execute<[{name:string}[]]>([{sql:"SELECT name FROM pragma_table_info('google_identity')",mode:'all'}])
  expect(columns.map(c=>c.name).sort()).toEqual(['created_at','display_name','id','provider','sub'])
  // New routes reject unknown fields and revoked sessions just like the old ones.
  expect((await f.send('student','POST','/student/identity/google/start',browser.header,{purpose:'login',extra:1})).statusCode).toBe(400)
  expect((await f.send('student','POST',`/student/activities/${f.id}/history-binding`,browser.header,{requestId:randomUUID(),expectedCredentialRevision:1,groupId:'x'})).statusCode).toBe(400)
  await f.db.execute([{sql:"DELETE FROM session WHERE role='student'"}])
  expect((await f.send('student','POST',`/student/activities/${f.id}/history-binding`,browser.header,{requestId:randomUUID(),expectedCredentialRevision:1})).json().code).toBe('GROUP_SESSION_REQUIRED')
 }finally{await f.close()}
},20000)

test('display bookkeeping is teacher-only: students cannot reach display status, pause or release',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'}],groups:['A']})
 try{
  const cookie=f.groups.get('A')!.cookie
  for(const [method,path] of [['GET','display-status'],['POST','display/pause'],['POST','display/release']] as const){
   const r=await f.entries.student.inject({method,url:`/teacher/activities/${f.id}/${path}`,payload:method==='POST'?{requestId:randomUUID(),expectedRevision:1}:undefined,headers:{host:'127.0.0.1:4174',origin:'http://127.0.0.1:4174',cookie}})
   expect(r.statusCode).toBe(403)
  }
  expect((await f.req(`${f.base}/display-status`,undefined,f.other.cookie)).statusCode).toBe(404)
 }finally{await f.close()}
},20000)
