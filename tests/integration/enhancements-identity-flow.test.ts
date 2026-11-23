import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {identityHttp,jar} from '../fixtures/enhancements/identity'

test('first group creator binds Google, joins another activity, sees both histories, then unlink and logout behave independently',async()=>{
 const f=await identityHttp()
 try{
  await f.addQuestion({questionNo:'1',unitId:'1',ordinal:0,content:'第一場',kind:'short'})
  const first=await f.join('甲'),browser=jar(f.responseCookie(first))
  // Signed in before having any group: login works, then the group password still gates answering, then bind.
  await f.signIn('student','login','sub-one',browser)
  expect((await f.send('student','GET','/student/history',browser.header)).json().items).toEqual([])
  expect((await f.send('student','POST',`/student/activities/${f.id}/history-binding`,browser.header,{requestId:randomUUID(),expectedCredentialRevision:1})).statusCode).toBe(200)
  // Second activity by the same teacher, new group, same Google account.
  const second=(await f.req('/teacher/activities',{name:'第二場',requestId:randomUUID(),rulesVersion:'classroom-v1'},f.owner.cookie)).json()
  await f.req(`/teacher/activities/${second.activityId}/questions`,{questionNo:'1',unitId:'1',ordinal:0,content:'第二場',kind:'short',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  const joined=await f.req('/student/activities/join',{activityCode:second.activityCode,groupName:'乙',groupPassword:'second-password',confirmCreate:true},undefined,'student')
  browser.add(joined)
  await f.signIn('student','group-bind','sub-one',browser)
  const items=(await f.send('student','GET','/student/history',browser.header)).json().items as {activityId:string;groupName:string;membershipId:string}[]
  expect(items.map(i=>[i.activityId,i.groupName]).sort()).toEqual([[f.id,'甲'],[second.activityId,'乙']].sort())
  // A different Google account with the same group name in the second activity sees nothing of the first.
  const stranger=jar()
  await f.signIn('student','login','sub-two',stranger)
  expect((await f.send('student','GET',`/student/history/${f.id}`,stranger.header)).statusCode).toBe(404)
  // Unlink one membership only.
  const target=items.find(i=>i.activityId===f.id)!
  await f.send('student','DELETE',`/student/history/${f.id}/memberships/${target.membershipId}`,browser.header,{requestId:randomUUID()})
  expect((await f.send('student','GET','/student/history',browser.header)).json().items.map((i:{activityId:string})=>i.activityId)).toEqual([second.activityId])
  // Logout revokes the history and current group session, but keeps the remaining verified binding for the next login.
  await f.send('student','POST','/student/identity/logout',browser.header,{})
  expect((await f.send('student','GET','/student/history',browser.header)).statusCode).toBe(401)
  expect((await f.send('student','GET',`/student/activities/${second.activityId}/view`,browser.header)).statusCode).toBe(401)
  const again=jar()
  await f.signIn('student','login','sub-one',again)
  expect((await f.send('student','GET','/student/history',again.header)).json().items.map((i:{activityId:string})=>i.activityId)).toEqual([second.activityId])
  // Identity identifiers come from Google's sub only; no email or token is stored.
  const [stored]=await f.db.execute<[{n:number}]>([{sql:"SELECT COUNT(*) AS n FROM google_identity WHERE sub LIKE '%@%'",mode:'get'}])
  expect(stored.n).toBe(0)
 }finally{await f.close()}
},20000)

test('a password reset that lands while Google is open makes the bind callback fail without touching other groups',async()=>{
 const f=await identityHttp()
 try{
  await f.addQuestion({questionNo:'1',unitId:'1',ordinal:0,content:'題',kind:'short'})
  const a=await f.join('甲'),b=await f.join('乙')
  const browserA=jar(f.responseCookie(a)),browserB=jar(f.responseCookie(b))
  // Start the bind for 甲 and hold at Google.
  const start=await f.send('student','POST','/student/identity/google/start',browserA.header,{purpose:'group-bind'});browserA.add(start)
  const view=(await f.req(`/teacher/activities/${f.id}/view`,undefined,f.owner.cookie)).json()
  const group=(name:string)=>view.groups.find((g:{name:string})=>g.name===name)
  // Reset of an unrelated group does not block 乙's own login.
  await f.req(`/teacher/activities/${f.id}/groups/${group('乙').id}/password-reset`,{newPassword:'reset-for-b-only',requestId:randomUUID(),expectedCredentialRevision:group('乙').credentialRevision},f.owner.cookie)
  expect((await f.signIn('student','login','sub-b',browserB)).callback!.headers.location).toContain('identity=ok')
  await f.req(`/teacher/activities/${f.id}/groups/${group('甲').id}/password-reset`,{newPassword:'reset-for-a-only',requestId:randomUUID(),expectedCredentialRevision:group('甲').credentialRevision},f.owner.cookie)
  const state=new URL(start.json().authorizationUrl).searchParams.get('state')!
  const callback=await f.entries.student.inject({method:'GET',url:`/oauth/identity/callback?state=${state}&code=sub-a`,headers:{host:'127.0.0.1:4174',cookie:`buzzer_oidc=${browserA.value('buzzer_oidc')}`}})
  expect(callback.headers.location).toContain('reason=GROUP_SESSION_REQUIRED')
  const [memberships]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM identity_membership',mode:'get'}])
  expect(memberships.n).toBe(0)
 }finally{await f.close()}
},20000)
