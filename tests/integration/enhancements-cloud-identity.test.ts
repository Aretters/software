import {test,expect,afterEach} from 'vitest'
import {fakeVerifier} from '../fixtures/enhancements/identity'
import {ClassroomDatabase} from '../../apps/server/src/db/writer'
import {createCloudEntry} from '../../apps/server/src/http/bootstrap'
import {registerPrepareRoutes} from '../../apps/server/src/http/prepare-routes'
import {registerIdentityRoutes,registerIdentityCallback} from '../../apps/server/src/http/identity-routes'
import {IdentityFlow,identityConfig} from '../../apps/server/src/identity/oidc'
import {configureCookies} from '../../apps/server/src/auth/session'

afterEach(()=>configureCookies({secure:false}))

test('cloud HTTPS: single callback on the shared instance, Secure history cookie, Lax callback cookie only on its path, Host enforced',async()=>{
 configureCookies({secure:true})
 const origin=new URL('https://buzzer.example.test'),db=new ClassroomDatabase(':memory:')
 const config=identityConfig({GOOGLE_OAUTH_CLIENT_ID:'web-client',GOOGLE_OAUTH_CLIENT_SECRET:'web-secret'},origin.toString())!
 expect(config.redirectUri).toBe('https://buzzer.example.test/oauth/identity/callback')
 expect(identityConfig({GOOGLE_IDENTITY_CLIENT_ID:'id-only',GOOGLE_IDENTITY_CLIENT_SECRET:'s',GOOGLE_OAUTH_CLIENT_ID:'web'},origin.toString())?.clientId).toBe('id-only')
 expect(identityConfig({},origin.toString())).toBeUndefined()
 const flows={teacher:new IdentityFlow(config,fakeVerifier),student:new IdentityFlow(config,fakeVerifier)}
 const entry=createCloudEntry({origin,port:0},apps=>{registerPrepareRoutes(apps,db,{username:'',passwordHash:''});registerIdentityRoutes(apps,db,flows);for(const app of new Set([apps.teacher,apps.student]))registerIdentityCallback(app,db,flows)})
 try{
  const app=entry.teacher
  expect(app).toBe(entry.student)
  const start=await app.inject({method:'POST',url:'/student/identity/google/start',payload:{purpose:'login'},headers:{host:origin.host,origin:origin.origin}})
  expect(start.statusCode).toBe(200)
  const cookies=([] as string[]).concat(start.headers['set-cookie'] as string[])
  const callbackCookie=cookies.find(c=>c.startsWith('buzzer_oidc='))!
  expect(callbackCookie).toMatch(/SameSite=Lax; Path=\/oauth\/identity\/callback; Max-Age=600; Secure/)
  expect(cookies.find(c=>c.startsWith('buzzer_browser_student='))).toMatch(/SameSite=Strict; Path=\/student;.*Secure/)
  const nonce=callbackCookie.split(';')[0].split('=')[1],state=new URL(start.json().authorizationUrl).searchParams.get('state')!
  expect(new URL(start.json().authorizationUrl).searchParams.get('redirect_uri')).toBe(config.redirectUri)
  const wrongHost=await app.inject({method:'GET',url:`/oauth/identity/callback?state=${state}&code=sub-cloud`,headers:{host:'evil.example.test',cookie:`buzzer_oidc=${nonce}`}})
  expect(wrongHost.statusCode).toBe(403)
  const done=await app.inject({method:'GET',url:`/oauth/identity/callback?state=${state}&code=sub-cloud`,headers:{host:origin.host,cookie:`buzzer_oidc=${nonce}`}})
  expect(done.statusCode).toBe(303)
  const history=([] as string[]).concat(done.headers['set-cookie'] as string[]).find(c=>c.startsWith('buzzer_history_student='))!
  expect(history).toMatch(/HttpOnly; SameSite=Strict; Path=\/student; Max-Age=28800; Secure/)
  // Cross-site POST to start is still refused by the cloud Origin guard.
  expect((await app.inject({method:'POST',url:'/student/identity/google/start',payload:{purpose:'login'},headers:{host:origin.host,origin:'https://evil.example.test'}})).statusCode).toBe(403)
 }finally{await entry.close();await db.close()}
},20000)
