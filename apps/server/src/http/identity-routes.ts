import type {FastifyInstance,FastifyReply,FastifyRequest} from 'fastify'
import {randomBytes} from 'node:crypto'
import type {ClassroomDatabase} from '../db/writer.ts'
import {getSession,cookieSecure,createToken,requestTokenHash,tokenHash,sessionSeconds,clearCookie} from '../auth/session.ts'
import {record,uuid} from '../auth/validation.ts'
import {IdentityError,type IdentityFlow,type IdentityRole} from '../identity/oidc.ts'

type Flows={teacher?:IdentityFlow;student?:IdentityFlow}
const historyCookie=(role:IdentityRole)=>`buzzer_history_${role}`
const browserCookie=(role:IdentityRole)=>`buzzer_browser_${role}`
const callbackCookie='buzzer_oidc'
const callbackPath='/oauth/identity/callback'
const secure=()=>cookieSecure()?'; Secure':''

function readCookie(request:FastifyRequest,name:string){
 const value=request.headers.cookie?.split(';').map(p=>p.trim()).find(p=>p.startsWith(name+'='))?.slice(name.length+1)
 return value&&/^[\w-]{20,128}$/.test(value)?value:undefined
}
/** History cookies: HttpOnly, SameSite=Strict, role path, 8h; never relaxed for the callback. */
const setHistory=(role:IdentityRole,token:string)=>`${historyCookie(role)}=${token}; HttpOnly; SameSite=Strict; Path=/${role}; Max-Age=${sessionSeconds}${secure()}`
const clearHistory=(role:IdentityRole)=>`${historyCookie(role)}=; HttpOnly; SameSite=Strict; Path=/${role}; Max-Age=0${secure()}`
/** The only Lax cookie: short-lived and limited to the callback path, it ties the callback to the browser that started it. */
const setCallback=(nonce:string)=>`${callbackCookie}=${nonce}; HttpOnly; SameSite=Lax; Path=${callbackPath}; Max-Age=600${secure()}`
const clearCallback=()=>`${callbackCookie}=; HttpOnly; SameSite=Lax; Path=${callbackPath}; Max-Age=0${secure()}`

const messages:Record<string,[number,string]>={
 HISTORY_LOGIN_REQUIRED:[401,'請先用 Google 登入歷史紀錄'],TEACHER_NOT_LINKED:[403,'這個 Google 帳號尚未連結老師帳號，請先以老師帳號登入後連結'],
 TEACHER_ALREADY_LINKED:[409,'這個老師帳號或 Google 帳號已連結其他帳號'],IDENTITY_MISMATCH:[409,'目前登入的 Google 帳號與這次綁定不同，請先登出歷史紀錄'],
 GROUP_SESSION_REQUIRED:[401,'請先用組密碼加入本組，再綁定歷史紀錄'],LOGIN_REQUIRED:[401,'老師登入已失效，請重新登入'],VERSION_CONFLICT:[409,'組密碼已重設，請重新加入後再綁定'],
 MEMBERSHIP_REQUIRED:[409,'這場活動有多個綁定，請選擇要查看的組別'],NOT_FOUND:[404,'找不到可查看的歷史紀錄'],INVALID_QUERY:[400,'分頁或查詢格式不正確，請重新載入'],
 REQUEST_CONFLICT:[409,'此操作識別已用於其他內容，請重新操作'],INVALID_INPUT:[400,'請檢查輸入欄位後重新送出'],
}
function failure(request:FastifyRequest,reply:FastifyReply,error:unknown){
 const code=error instanceof Error&&error.message.startsWith('DOMAIN:')?error.message.slice(7):'OPERATION_FAILED'
 const [status,message]=messages[code]??[500,'操作未完成，請稍後重試']
 return reply.code(status).header('Cache-Control','private, no-store').send({code,message,requestId:request.id})
}

/** Every role gets a stable per-browser id so logout or a group switch can revoke pending intents (browser generation). */
function browserId(request:FastifyRequest,reply:FastifyReply,role:IdentityRole){
 let id=readCookie(request,browserCookie(role))
 if(!id){id=randomBytes(24).toString('base64url');reply.header('Set-Cookie',`${browserCookie(role)}=${id}; HttpOnly; SameSite=Strict; Path=/${role}; Max-Age=${sessionSeconds}${secure()}`)}
 return id
}
export function revokeBrowserIntents(flows:Flows,request:FastifyRequest,role:IdentityRole){const id=readCookie(request,browserCookie(role));if(id)flows[role]?.revokeBrowser(id)}
let registered:Flows={}
/** Role logout, account switch or group change elsewhere also invalidates this browser's pending Google intents. */
export function revokeRoleIntents(request:FastifyRequest,role:IdentityRole){revokeBrowserIntents(registered,request,role)}

function appendCookie(reply:FastifyReply,value:string){
 const prior=reply.getHeader('Set-Cookie')
 reply.header('Set-Cookie',prior===undefined?value:[...(Array.isArray(prior)?prior:[String(prior)]),value])
}

export function registerIdentityRoutes(apps:{teacher:FastifyInstance;student:FastifyInstance},db:ClassroomDatabase,flows:Flows){
 registered=flows
 for(const role of ['teacher','student'] as const){
  const app=apps[role],flow=flows[role]
  app.post(`/${role}/identity/google/start`,async(request,reply)=>{
   reply.header('Cache-Control','private, no-store')
   const body=record(request.body,['purpose','returnTo'])
   const allowed=role==='teacher'?['login','teacher-link']:['login','group-bind']
   if(!body||!allowed.includes(String(body.purpose))||body.returnTo!==undefined&&typeof body.returnTo!=='string')return failure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
   if(!flow)return reply.code(503).send({code:'IDENTITY_NOT_CONFIGURED',message:'尚未設定 Google 登入，請聯絡管理者',requestId:request.id})
   const purpose=body.purpose as 'login'|'teacher-link'|'group-bind'
   let initiatorSessionHash:string|null=null,credentialRevision:number|null=null,activityId:string|null=null,groupId:string|null=null
   if(purpose!=='login'){
    const session=await getSession(db,request,role)
    if(!session)return failure(request,reply,new Error(role==='teacher'?'DOMAIN:LOGIN_REQUIRED':'DOMAIN:GROUP_SESSION_REQUIRED'))
    initiatorSessionHash=session.token_hash??null
    if(role==='student'){
     const [guard]=await db.execute<[{revision:number}|undefined]>([{sql:'SELECT c.credential_revision AS revision FROM student_session_guard g JOIN session s ON s.token_hash=g.token_hash JOIN group_credential c ON c.activity_id=s.activity_id AND c.group_id=s.group_id WHERE g.token_hash=? AND g.credential_revision=c.credential_revision',params:[initiatorSessionHash],mode:'get'}])
     if(!guard)return failure(request,reply,new Error('DOMAIN:GROUP_SESSION_REQUIRED'))
     credentialRevision=guard.revision;activityId=session.activity_id;groupId=session.group_id
    }
   }
   const history=readCookie(request,historyCookie(role))
   try{
    const started=flow.begin({role,purpose,browserId:browserId(request,reply,role),initiatorSessionHash,credentialRevision,activityId,groupId,historySessionHash:history?tokenHash(history):null,returnTo:body.returnTo})
    appendCookie(reply,setCallback(started.browserNonce))
    return {authorizationUrl:started.authorizationUrl}
   }catch(error){return reply.code(503).header('Retry-After','1').send({code:'IDENTITY_BUSY',message:error instanceof Error?error.message:'請稍後再試',requestId:request.id})}
  })
  app.get(`/${role}/identity/me`,async(request,reply)=>{
   reply.header('Cache-Control','private, no-store')
   const history=readCookie(request,historyCookie(role))
   return db.operation('identity',{kind:'me',role,historyHash:history?tokenHash(history):undefined})
  })
  app.post(`/${role}/identity/logout`,async(request,reply)=>{
   const history=readCookie(request,historyCookie(role))
   if(request.body!==undefined&&!record(request.body,[]))return failure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
   revokeBrowserIntents(flows,request,role)
   await db.operation('identity',{kind:'logout',role,historyHash:history?tokenHash(history):undefined,roleSessionHash:requestTokenHash(request,role)})
   reply.header('Set-Cookie',[clearHistory(role),clearCookie(role)]).header('Cache-Control','private, no-store')
   return {signedOut:true}
  })
  const historyHash=(request:FastifyRequest)=>{const v=readCookie(request,historyCookie(role));return v?tokenHash(v):undefined}
  app.get(`/${role}/history`,async(request,reply)=>{
   reply.header('Cache-Control','private, no-store')
   try{return await db.operation('identity',{kind:`${role}-history`,historyHash:historyHash(request),query:request.query})}catch(error){return failure(request,reply,error)}
  })
  app.get<{Params:{activityId:string};Querystring:Record<string,string>}>(`/${role}/history/:activityId`,async(request,reply)=>{
   reply.header('Cache-Control','private, no-store')
   const allowed=role==='student'?['membershipId']:[]
   if(Object.keys(request.query).some(k=>!allowed.includes(k))||request.query.membershipId!==undefined&&!uuid(request.query.membershipId))return failure(request,reply,new Error('DOMAIN:INVALID_QUERY'))
   try{return await db.operation('identity',{kind:`${role}-history-detail`,historyHash:historyHash(request),activityId:request.params.activityId,membershipId:request.query.membershipId})}catch(error){return failure(request,reply,error)}
  })
 }
 apps.student.post<{Params:{id:string}}>('/student/activities/:id/history-binding',async(request,reply)=>{
  reply.header('Cache-Control','private, no-store')
  const body=record(request.body,['requestId','expectedCredentialRevision'])
  if(!body||!uuid(body.requestId)||typeof body.expectedCredentialRevision!=='number'||!Number.isSafeInteger(body.expectedCredentialRevision))return failure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
  const history=readCookie(request,historyCookie('student'))
  try{return await db.operation('identity',{kind:'bind',historyHash:history?tokenHash(history):undefined,sessionHash:requestTokenHash(request,'student'),activityId:request.params.id,...body})}catch(error){return failure(request,reply,error)}
 })
 apps.student.delete<{Params:{activityId:string;membershipId:string}}>('/student/history/:activityId/memberships/:membershipId',async(request,reply)=>{
  reply.header('Cache-Control','private, no-store')
  const body=record(request.body,['requestId'])
  if(!body||!uuid(body.requestId))return failure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
  const history=readCookie(request,historyCookie('student'))
  try{return await db.operation('identity',{kind:'unlink',historyHash:history?tokenHash(history):undefined,activityId:request.params.activityId,membershipId:request.params.membershipId})}catch(error){return failure(request,reply,error)}
 })
}

/** Registered once per serving instance; in cloud mode teacher and student share one instance and one callback. */
export function registerIdentityCallback(app:FastifyInstance,db:ClassroomDatabase,flows:Flows){
 app.get<{Querystring:Record<string,string|undefined>}>(callbackPath,async(request,reply)=>{
  reply.header('Cache-Control','no-store').header('Referrer-Policy','no-referrer')
  const nonce=readCookie(request,callbackCookie)
  // The state is only valid for the flow that issued it; try each configured role flow without leaking which one matched.
  for(const role of ['teacher','student'] as const){
   const flow=flows[role]
   if(!flow)continue
   try{
    const {intent,identity}=await flow.complete(request.query.state,request.query.code,nonce,request.query.error)
    const token=createToken()
    try{
     await db.operation('identity',{kind:'complete',role:intent.role,purpose:intent.purpose,sub:identity.sub,displayName:identity.name,initiatorSessionHash:intent.initiatorSessionHash,credentialRevision:intent.credentialRevision,activityId:intent.activityId,groupId:intent.groupId,existingHistoryHash:intent.historySessionHash,historyTokenHash:token.hash,expires:token.expires})
    }catch(error){
     const code=error instanceof Error?error.message.replace('DOMAIN:',''):'FAILED'
     reply.header('Set-Cookie',clearCallback())
     return reply.redirect(withStatus(intent.returnTo,'error',code),303)
    }
    reply.header('Set-Cookie',[clearCallback(),setHistory(intent.role,token.token)])
    return reply.redirect(withStatus(intent.returnTo,'ok'),303)
   }catch(error){
    if(error instanceof IdentityError&&error.returnTo==='/')continue
    reply.header('Set-Cookie',clearCallback())
    return reply.redirect(withStatus(error instanceof IdentityError?error.returnTo:`/${role}`,'error'),303)
   }
  }
  reply.header('Set-Cookie',clearCallback())
  return reply.redirect('/?identity=error',303)
 })
}

function withStatus(returnTo:string,status:'ok'|'error',code?:string){
 const url=new URL(returnTo,'http://placeholder')
 url.searchParams.set('identity',status)
 if(code&&/^[A-Z_]{1,40}$/.test(code))url.searchParams.set('reason',code)
 return url.pathname+url.search
}
