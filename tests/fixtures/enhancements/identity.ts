import {classroomHttp,responseCookie} from './http'
import {IdentityFlow,type TokenVerifier} from '../../../apps/server/src/identity/oidc'
import {registerIdentityRoutes,registerIdentityCallback} from '../../../apps/server/src/http/identity-routes'

/** Fake Google: the authorization "code" names the sub; no network, no real credentials. */
export const fakeVerifier:TokenVerifier=async({code})=>{if(!code.startsWith('sub-'))throw Error('rejected');return {sub:code,name:'測試 '+code}}

export function jar(...cookies:(string|undefined)[]){
 const map=new Map<string,string>()
 for(const c of cookies)for(const part of (c??'').split(';').map(p=>p.trim()).filter(Boolean)){const [k,...v]=part.split('=');map.set(k,v.join('='))}
 return {
  add(response:{cookies:{name:string;value:string}[]}){for(const c of response.cookies){if(c.value)map.set(c.name,c.value);else map.delete(c.name)}return this},
  get header(){return [...map].map(([k,v])=>`${k}=${v}`).join('; ')},
  value(name:string){return map.get(name)},
 }
}

export async function identityHttp(now:()=>number=Date.now,extra?:(app:Parameters<NonNullable<Parameters<typeof classroomHttp>[0]>>[0])=>void){
 let flows:{teacher:IdentityFlow;student:IdentityFlow}|undefined
 const f=await classroomHttp(app=>{
  flows={teacher:new IdentityFlow({clientId:'client',clientSecret:'secret',redirectUri:'http://127.0.0.1:4173/oauth/identity/callback'},fakeVerifier,now),student:new IdentityFlow({clientId:'client',clientSecret:'secret',redirectUri:'http://127.0.0.1:4174/oauth/identity/callback'},fakeVerifier,now)}
  registerIdentityRoutes(app.entries,app.db,flows)
  registerIdentityCallback(app.entries.teacher,app.db,flows);registerIdentityCallback(app.entries.student,app.db,flows)
  extra?.(app)
 })
 const host=(role:'teacher'|'student')=>`127.0.0.1:${role==='teacher'?4173:4174}`
 const send=(role:'teacher'|'student',method:'GET'|'POST'|'DELETE',url:string,cookie?:string,payload?:object)=>f.entries[role].inject({method,url,payload,headers:{host:host(role),origin:`http://${host(role)}`,...(cookie?{cookie}:{})}})
 /** Full start → Google → callback round trip in one browser cookie jar. */
 async function signIn(role:'teacher'|'student',purpose:string,sub:string,browser:ReturnType<typeof jar>,options:{returnTo?:string;tamper?:(state:string)=>{state?:string;code?:string;cookie?:string;error?:string}}={}){
  const start=await send(role,'POST',`/${role}/identity/google/start`,browser.header,{purpose,...(options.returnTo?{returnTo:options.returnTo}:{})})
  if(start.statusCode!==200)return {start,callback:undefined}
  browser.add(start)
  const url=new URL(start.json().authorizationUrl),state=url.searchParams.get('state')!
  const t=options.tamper?.(state)??{}
  const query=new URLSearchParams({state:t.state??state,...(t.error?{error:t.error}:{code:t.code??sub})})
  const callback=await f.entries[role].inject({method:'GET',url:`/oauth/identity/callback?${query}`,headers:{host:host(role),cookie:t.cookie??`buzzer_oidc=${browser.value('buzzer_oidc')}`}})
  browser.add(callback)
  return {start,callback,url}
 }
 return {...f,flows:flows!,send,signIn,responseCookie}
}
