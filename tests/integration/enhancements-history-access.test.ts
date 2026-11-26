import {seedHistoricalActivity} from '../fixtures/activity-history'
import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {identityHttp,jar} from '../fixtures/enhancements/identity'

async function classroom(){
 const f=await identityHttp()
 for(const [ordinal,questionNo] of ['1','2'].entries())await f.addQuestion({questionNo,unitId:questionNo,ordinal,content:'題目'+questionNo,kind:'single-choice',options:[{optionId:'a',text:'甲'},{optionId:'b',text:'乙'}],correctOptionId:'a'})
 const join=async(name:string,password='group-test-password')=>{const r=await f.join(name,password);return {groupId:r.json().groupId as string,browser:jar(f.responseCookie(r))}}
 return {f,join}
}

test('two Google subs with the same display name stay separate; each account must prove its own group membership',async()=>{
 const {f,join}=await classroom()
 try{
  const a=await join('甲'),a2=await join('甲'),b=await join('乙')
  await f.signIn('student','group-bind','sub-one',a.browser)
  // Different device, same group, different Google account: needs its own proof.
  expect((await f.send('student','GET','/student/history',a2.browser.header)).statusCode).toBe(401)
  await f.signIn('student','group-bind','sub-two',a2.browser)
  await f.signIn('student','group-bind','sub-three',b.browser)
  const list=async(browser:ReturnType<typeof jar>)=>(await f.send('student','GET','/student/history',browser.header)).json().items.map((i:{groupName:string})=>i.groupName)
  expect(await list(a.browser)).toEqual(['甲']);expect(await list(a2.browser)).toEqual(['甲']);expect(await list(b.browser)).toEqual(['乙'])
  const [rows]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(DISTINCT identity_id) AS n FROM identity_membership',mode:'get'}])
  expect(rows.n).toBe(3)
  // There is no parameter to pick someone else's group: a foreign membership id is just "not found".
  const foreign=(await f.send('student','GET','/student/history',b.browser.header)).json().items[0].membershipId
  expect((await f.send('student','GET',`/student/history/${f.id}?membershipId=${foreign}`,a.browser.header)).statusCode).toBe(404)
  expect((await f.send('student','GET',`/student/history/${f.id}?groupId=${b.groupId}`,a.browser.header)).statusCode).toBe(400)
  // A bind-in-progress with a different signed-in account is refused instead of merging identities.
  expect((await f.signIn('student','group-bind','sub-other',a.browser)).callback!.headers.location).toContain('reason=IDENTITY_MISMATCH')
 }finally{await f.close()}
},20000)

test('direct bind requires both sessions and the current credential revision; reset revokes the session but keeps verified history',async()=>{
 const {f,join}=await classroom()
 try{
  const a=await join('甲')
  await f.signIn('student','login','sub-one',a.browser)
  const bind=(revision:number,requestId=randomUUID())=>f.send('student','POST',`/student/activities/${f.id}/history-binding`,a.browser.header,{requestId,expectedCredentialRevision:revision})
  expect((await bind(2)).json().code).toBe('VERSION_CONFLICT')
  const requestId=randomUUID(),first=await bind(1,requestId)
  expect(first.statusCode).toBe(200)
  expect((await bind(1,requestId)).json()).toEqual(first.json())
  const view=(await f.req(`/teacher/activities/${f.id}/view`,undefined,f.owner.cookie)).json()
  await f.req(`/teacher/activities/${f.id}/groups/${a.groupId}/password-reset`,{newPassword:'brand-new-password',requestId:randomUUID(),expectedCredentialRevision:view.groups[0].credentialRevision},f.owner.cookie)
  // Old group session is revoked: neither binding again nor replaying the old receipt works.
  expect((await bind(1,requestId)).json().code).toBe('GROUP_SESSION_REQUIRED')
  expect((await f.signIn('student','group-bind','sub-one',a.browser)).start.json().code).toBe('GROUP_SESSION_REQUIRED')
  // History stays, because the binding was verified before the reset.
  expect((await f.send('student','GET','/student/history',a.browser.header)).json().items).toHaveLength(1)
  // Guessing a group name after the activity ended is not proof of membership.
  await f.req(`/teacher/activities/${f.id}/start`,{},f.owner.cookie);await f.req(`/teacher/activities/${f.id}/end`,{},f.owner.cookie)
  const late=await f.join('甲','brand-new-password')
  expect(late.statusCode).toBe(409)
 }finally{await f.close()}
},20000)

test('history detail shows only published units, never open single-choice auto results; unlink stops access but keeps teacher data',async()=>{
 const {f,join}=await classroom()
 try{
  const a=await join('甲')
  await f.signIn('student','group-bind','sub-one',a.browser)
  await f.req(`/teacher/activities/${f.id}/start`,{},f.owner.cookie)
  await f.req(`/teacher/activities/${f.id}/units/open`,{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  const login=(await f.join('甲')).cookies
  const group=jar(...login.map(c=>`${c.name}=${c.value}`))
  await f.req(`/student/activities/${f.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',optionId:'a',wager:3}]},group.header,'student')
  const detail=async()=>(await f.send('student','GET',`/student/history/${f.id}`,a.browser.header)).json()
  const open=await detail()
  expect(open.rows[0]).toEqual({questionNo:'1',content:'題目1',answerText:'甲',wager:3,status:'unpublished'})
  expect(JSON.stringify(open)).not.toMatch(/correct|wagerScore":3|referenceAnswer/)
  expect(open.totalScore).toBe(0)
  await f.req(`/teacher/activities/${f.id}/units/close`,{unitId:'1',expectedRevision:1,requestId:randomUUID()},f.owner.cookie)
  const closed=await detail()
  expect(closed.rows[0]).toMatchObject({status:'correct',wagerScore:3,speedScore:4});expect(closed.totalScore).toBe(7)
  // Pagination bounds are the same as all other lists.
  for(const bad of ['limit=0','limit=51','limit=1.5','limit=abc','cursor=bad'])expect((await f.send('student','GET',`/student/history?${bad}`,a.browser.header)).statusCode).toBe(400)
  const membership=closed.membershipId
  expect((await f.send('student','DELETE',`/student/history/${f.id}/memberships/${randomUUID()}`,a.browser.header,{requestId:randomUUID()})).statusCode).toBe(404)
  expect((await f.send('student','DELETE',`/student/history/${f.id}/memberships/${membership}`,a.browser.header,{requestId:randomUUID()})).json()).toEqual({unlinked:true})
  expect((await f.send('student','GET',`/student/history/${f.id}`,a.browser.header)).statusCode).toBe(404)
  const [kept]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM submission WHERE activity_id=?',params:[f.id],mode:'get'}])
  expect(kept.n).toBe(1)
 }finally{await f.close()}
},20000)

test('one account with two valid groups in an activity must pick an exact membership; teacher history marks legacy scores as not provided',async()=>{
 const {f,join}=await classroom()
 try{
  const a=await join('甲'),b=await join('乙')
  await f.signIn('student','group-bind','sub-one',a.browser)
  b.browser.add({cookies:[{name:'buzzer_history_student',value:a.browser.value('buzzer_history_student')!}]})
  expect((await f.send('student','POST',`/student/activities/${f.id}/history-binding`,b.browser.header,{requestId:randomUUID(),expectedCredentialRevision:1})).statusCode).toBe(200)
  expect((await f.send('student','GET',`/student/history/${f.id}`,a.browser.header)).json().code).toBe('MEMBERSHIP_REQUIRED')
  const items=(await f.send('student','GET','/student/history',a.browser.header)).json().items as {membershipId:string;groupName:string}[]
  for(const item of items)expect((await f.send('student','GET',`/student/history/${f.id}?membershipId=${item.membershipId}`,a.browser.header)).json().groupName).toBe(item.groupName)
  // A legacy activity of the same teacher: history lists it without inventing a wager/speed split.
  const legacy=await seedHistoricalActivity(f.db,f.owner.cookie,{name:'舊活動',requestId:randomUUID()})
  const teacher=jar(f.owner.cookie)
  await f.signIn('teacher','teacher-link','sub-teacher',teacher)
  const page=(await f.send('teacher','GET','/teacher/history?limit=1',teacher.header)).json()
  expect(page.items).toHaveLength(1);expect(page.nextCursor).toBeTruthy()
  // A cursor from another role or list is rejected.
  expect((await f.send('student','GET',`/student/history?cursor=${page.nextCursor}`,a.browser.header)).statusCode).toBe(400)
  const detail=(await f.send('teacher','GET',`/teacher/history/${legacy.activityId}`,teacher.header)).json()
  expect(detail).toMatchObject({rulesVersion:null,scoreBreakdown:'not-provided'})
  // Another teacher's history session cannot read this teacher's activities.
  expect((await f.send('teacher','GET',`/teacher/history/${f.id}`,a.browser.header)).statusCode).toBe(401)
 }finally{await f.close()}
},20000)
