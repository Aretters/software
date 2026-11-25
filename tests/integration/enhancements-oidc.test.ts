import {test,expect} from 'vitest'
import {createHash} from 'node:crypto'
import {IdentityFlow,googleTokenVerifier,safeIdentityReturn,identityIntentLimit} from '../../apps/server/src/identity/oidc'
import {fakeVerifier,identityHttp,jar} from '../fixtures/enhancements/identity'

const config={clientId:'client',clientSecret:'secret',redirectUri:'https://example.test/oauth/identity/callback'}
const intent={role:'student' as const,purpose:'login' as const,browserId:'browser-a',initiatorSessionHash:null,credentialRevision:null,activityId:null,groupId:null,historySessionHash:null,returnTo:'/student'}
const stateOf=(url:string)=>new URL(url).searchParams.get('state')!

test('authorization URL uses openid profile only, S256 PKCE, nonce and a one-shot state; replay, cancel and expiry all fail',async()=>{
 let now=1_000,seen:{verifier:string;nonce:string}|undefined
 const flow=new IdentityFlow(config,async input=>{seen=input;return {sub:'sub-1',name:null}},()=>now)
 const first=flow.begin(intent),url=new URL(first.authorizationUrl)
 expect(url.searchParams.get('scope')).toBe('openid profile')
 expect(url.searchParams.get('code_challenge_method')).toBe('S256')
 expect(url.searchParams.get('scope')).not.toContain('spreadsheets')
 expect((await flow.complete(stateOf(first.authorizationUrl),'code',first.browserNonce)).identity.sub).toBe('sub-1')
 expect(url.searchParams.get('code_challenge')).toBe(createHash('sha256').update(seen!.verifier).digest('base64url'))
 expect(url.searchParams.get('nonce')).toBe(seen!.nonce)
 await expect(flow.complete(stateOf(first.authorizationUrl),'code',first.browserNonce)).rejects.toThrow('過期或無效')
 const cancelled=flow.begin(intent)
 await expect(flow.complete(stateOf(cancelled.authorizationUrl),undefined,cancelled.browserNonce,'access_denied')).rejects.toThrow('取消')
 await expect(flow.complete(stateOf(cancelled.authorizationUrl),'code',cancelled.browserNonce)).rejects.toThrow('過期或無效')
 const late=flow.begin(intent);now+=10*60*1000
 await expect(flow.complete(stateOf(late.authorizationUrl),'code',late.browserNonce)).rejects.toThrow('過期或無效')
})

test('missing or foreign browser nonce, a logout during the round trip, and the 200 intent bound are all refused',async()=>{
 const flow=new IdentityFlow(config,fakeVerifier)
 const a=flow.begin(intent)
 await expect(flow.complete(stateOf(a.authorizationUrl),'sub-1',undefined)).rejects.toThrow('不是由這個瀏覽器發起')
 const b=flow.begin(intent),c=flow.begin({...intent,browserId:'browser-b'})
 await expect(flow.complete(stateOf(b.authorizationUrl),'sub-1',c.browserNonce)).rejects.toThrow('不是由這個瀏覽器發起')
 const d=flow.begin(intent);flow.revokeBrowser('browser-a')
 await expect(flow.complete(stateOf(d.authorizationUrl),'sub-1',d.browserNonce)).rejects.toThrow('過期或無效')
 const limited=new IdentityFlow(config,fakeVerifier)
 for(let i=0;i<identityIntentLimit;i++)limited.begin({...intent,browserId:'b'+i})
 expect(()=>limited.begin(intent)).toThrow('過多')
})

test('malicious returnTo values fall back to the role page',()=>{
 for(const bad of ['https://evil.test','//evil.test','/teacher','/student/../teacher','/student?x=<script>',123])expect(safeIdentityReturn('student',bad)).toBe('/student?history=1')
 expect(safeIdentityReturn('student','/student?history=1')).toBe('/student?history=1')
})

test('ID token claims: issuer, audience, nonce, azp and expiry are all enforced after the PKCE exchange',async()=>{
 const exchange=(async()=>Response.json({id_token:'signed'})) as unknown as typeof fetch
 const valid={iss:'https://accounts.google.com',sub:'sub-1',aud:'client',nonce:'n',exp:Math.floor(Date.now()/1000)+600}
 const check=(claims:Record<string,unknown>)=>googleTokenVerifier(config,exchange,async()=>({...valid,...claims}) as typeof valid)({code:'c',verifier:'v',nonce:'n'})
 await expect(check({})).resolves.toEqual({sub:'sub-1',name:null})
 for(const bad of [{iss:'https://evil.test'},{aud:'other'},{nonce:'replayed'},{exp:1},{aud:['client','other']},{aud:['client','other'],azp:'other'},{azp:'other'},{sub:''}])await expect(check(bad)).rejects.toThrow()
 await expect(check({aud:['client','other'],azp:'client'})).resolves.toMatchObject({sub:'sub-1'})
 const failed=googleTokenVerifier(config,(async()=>new Response('{}',{status:400})) as unknown as typeof fetch,async()=>valid)
 await expect(failed({code:'c',verifier:'v',nonce:'n'})).rejects.toThrow()
})

test('purpose matrix over HTTP: student login needs no group; teacher login requires a linked sub; link and bind require the originating session',async()=>{
 const f=await identityHttp()
 try{
  const student=jar()
  const login=await f.signIn('student','login','sub-alone',student)
  expect(login.callback!.statusCode).toBe(303);expect(login.callback!.headers.location).toBe('/student?history=1&identity=ok')
  expect(student.value('buzzer_history_student')).toBeTruthy()
  // A login gives no answer rights and no history without a verified binding.
  expect((await f.send('student','GET','/student/history',student.header)).json()).toEqual({items:[],nextCursor:null})
  expect((await f.send('student','GET',`/student/activities/${f.id}/view`,student.header)).statusCode).toBe(401)
  // group-bind without a group session is refused before any Google round trip.
  expect((await f.signIn('student','group-bind','sub-alone',jar())).start.json().code).toBe('GROUP_SESSION_REQUIRED')
  // teacher login (008): an unlinked Google sub may sign in to its account page but never gains management rights or teacher history.
  const teacherBrowser=jar()
  const signedIn=await f.signIn('teacher','login','sub-teacher',teacherBrowser)
  expect(signedIn.callback!.headers.location).toBe('/teacher?history=1&identity=ok')
  expect((await f.send('teacher','GET','/teacher/history',teacherBrowser.header)).json().code).toBe('TEACHER_NOT_LINKED')
  expect((await f.send('teacher','GET',f.base??'/teacher/activities/'+f.id+'/view',teacherBrowser.header)).statusCode).toBe(401)
  expect((await f.signIn('teacher','teacher-link','sub-teacher',jar())).start.json().code).toBe('LOGIN_REQUIRED')
  const linking=jar(f.owner.cookie)
  expect((await f.signIn('teacher','teacher-link','sub-teacher',linking)).callback!.headers.location).toBe('/teacher?history=1&identity=ok')
  expect((await f.send('teacher','GET','/teacher/history',linking.header)).json().items.map((a:{activityId:string})=>a.activityId)).toEqual([f.id])
  // The same sub cannot be linked to a second teacher account, and the other teacher does not inherit it.
  const other=jar(f.other.cookie)
  expect((await f.signIn('teacher','teacher-link','sub-teacher',other)).callback!.headers.location).toContain('reason=TEACHER_ALREADY_LINKED')
  // Later plain login with the linked sub restores the teacher's history only.
  const fresh=jar()
  await f.signIn('teacher','login','sub-teacher',fresh)
  expect((await f.send('teacher','GET',`/teacher/history/${f.id}`,fresh.header)).json()).toMatchObject({activityId:f.id,rulesVersion:'classroom-v1'})
 }finally{await f.close()}
},20000)

test('callback refuses a foreign browser, a revoked teacher session mid-flight, and never echoes tokens',async()=>{
 const f=await identityHttp()
 try{
  const browser=jar(f.owner.cookie)
  const stolen=await f.signIn('teacher','teacher-link','sub-x',browser,{tamper:()=>({cookie:'buzzer_oidc=attacker-controlled-nonce-value-000'})})
  expect(stolen.callback!.headers.location).toContain('identity=error')
  // The teacher logs out while Google is open: the pending intent dies with the browser generation.
  const midway=jar(f.owner.cookie)
  const start=await f.send('teacher','POST','/teacher/identity/google/start',midway.header,{purpose:'teacher-link'});midway.add(start)
  await f.send('teacher','POST','/teacher/logout',midway.header,{})
  const state=new URL(start.json().authorizationUrl).searchParams.get('state')!
  const late=await f.entries.teacher.inject({method:'GET',url:`/oauth/identity/callback?state=${state}&code=sub-x`,headers:{host:'127.0.0.1:4173',cookie:`buzzer_oidc=${midway.value('buzzer_oidc')}`}})
  expect(late.headers.location).toContain('identity=error')
  expect(late.headers.location).not.toContain('sub-x');expect(String(late.headers['set-cookie'])).not.toContain('sub-x')
  const [links]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM teacher_identity',mode:'get'}])
  expect(links.n).toBe(0)
  // Unknown state never reveals which role flow exists.
  const unknown=await f.entries.student.inject({method:'GET',url:'/oauth/identity/callback?state=nope&code=sub-1',headers:{host:'127.0.0.1:4174'}})
  expect(unknown.headers.location).toBe('/?identity=error')
 }finally{await f.close()}
},20000)
