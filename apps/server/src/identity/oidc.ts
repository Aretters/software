import {createHash,randomBytes,timingSafeEqual} from 'node:crypto'
import {OAuth2Client} from 'google-auth-library'

/** Independent from the Sheets flow: openid profile only, never a Sheets scope, never stored tokens. */
export type IdentityPurpose='login'|'teacher-link'|'group-bind'
export type IdentityRole='teacher'|'student'
export type IdentityConfig={clientId:string;clientSecret:string;redirectUri:string}
export type VerifiedIdentity={sub:string;name:string|null}
export type PendingIdentity={role:IdentityRole;purpose:IdentityPurpose;browserId:string;browserGeneration:number;browserNonceHash:string;initiatorSessionHash:string|null;credentialRevision:number|null;activityId:string|null;groupId:string|null;historySessionHash:string|null;returnTo:string}
type Pending=PendingIdentity&{verifier:string;nonce:string;expires:number}
export type TokenVerifier=(input:{code:string;verifier:string;nonce:string})=>Promise<VerifiedIdentity>

export const identityIntentMs=10*60*1000
export const identityIntentLimit=200
const issuers=['https://accounts.google.com','accounts.google.com']
export const sha256=(value:string)=>createHash('sha256').update(value).digest('hex')

export class IdentityError extends Error {
 readonly returnTo:string
 constructor(message:string,returnTo:string){super(message);this.returnTo=returnTo}
}

/** Only same-site role pages, so the callback can never become an open redirect. */
export function safeIdentityReturn(role:IdentityRole,value:unknown){
 const fallback=`/${role}?history=1`
 return typeof value==='string'&&value.length<=200&&new RegExp(`^/${role}(?:\\?[\\w\\-=&%.]*)?$`).test(value)?value:fallback
}

export function identityConfig(env:Record<string,string|undefined>,origin:string){
 // A dedicated identity client is preferred; otherwise the already-registered web client is reused with a separate redirect URI.
 const clientId=(env.GOOGLE_IDENTITY_CLIENT_ID??env.GOOGLE_OAUTH_CLIENT_ID??'').trim(),clientSecret=(env.GOOGLE_IDENTITY_CLIENT_SECRET??env.GOOGLE_OAUTH_CLIENT_SECRET??'').trim()
 if(!clientId||!clientSecret)return undefined
 return {clientId,clientSecret,redirectUri:new URL('/oauth/identity/callback',origin).toString()}
}

/** Exchanges the code with PKCE, then verifies signature, iss, aud, exp, nonce and azp before any sub is trusted. */
type Claims={iss:string;sub:string;aud?:string|string[];azp?:string;exp?:number;nonce?:string;name?:string}
export function googleTokenVerifier(config:IdentityConfig,request:typeof fetch=fetch,verifySignature?:(idToken:string)=>Promise<Claims|undefined>):TokenVerifier{
 const client=new OAuth2Client({clientId:config.clientId})
 // Signature, aud and exp are checked by google-auth-library against Google's published keys.
 const signature=verifySignature??(async(idToken:string)=>(await client.verifyIdToken({idToken,audience:config.clientId})).getPayload() as Claims|undefined)
 return async({code,verifier,nonce})=>{
  const response=await request('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(10_000),body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,code,code_verifier:verifier,redirect_uri:config.redirectUri,grant_type:'authorization_code'})})
  if(!response.ok)throw new Error('exchange')
  const token=await response.json() as {id_token?:string}
  if(!token.id_token)throw new Error('id_token')
  const payload=await signature(token.id_token)
  const audience=Array.isArray(payload?.aud)?payload.aud:[payload?.aud]
  if(!payload||!issuers.includes(payload.iss)||!payload.sub||!audience.includes(config.clientId)||payload.nonce!==nonce||(audience.length>1||payload.azp!==undefined)&&payload.azp!==config.clientId||!payload.exp||payload.exp*1000<=Date.now())throw new Error('claims')
  return {sub:payload.sub,name:typeof payload.name==='string'?payload.name.slice(0,80):null}
 }
}

export class IdentityFlow {
 private readonly pending=new Map<string,Pending>()
 private readonly generations=new Map<string,number>()
 private readonly config:IdentityConfig
 private readonly verify:TokenVerifier
 private readonly now:()=>number
 constructor(config:IdentityConfig,verify:TokenVerifier,now:()=>number=Date.now){this.config=config;this.verify=verify;this.now=now}

 private prune(){const now=this.now();for(const [state,item] of this.pending)if(item.expires<=now)this.pending.delete(state)}
 generation(browserId:string){return this.generations.get(browserId)??0}

 /** Logout, account or group switch: every pending intent of this browser/role becomes stale at once. */
 revokeBrowser(browserId:string){
  this.generations.set(browserId,this.generation(browserId)+1)
  for(const [state,item] of this.pending)if(item.browserId===browserId)this.pending.delete(state)
  if(this.generations.size>10_000)this.generations.delete(this.generations.keys().next().value!)
 }

 begin(intent:Omit<PendingIdentity,'browserGeneration'|'browserNonceHash'|'returnTo'>&{returnTo:unknown}){
  this.prune()
  if(this.pending.size>=identityIntentLimit)throw new IdentityError('目前登入要求過多，請稍後再試',safeIdentityReturn(intent.role,intent.returnTo))
  const state=randomBytes(32).toString('base64url'),nonce=randomBytes(24).toString('base64url'),verifier=randomBytes(32).toString('base64url'),browserNonce=randomBytes(32).toString('base64url')
  this.pending.set(sha256(state),{...intent,returnTo:safeIdentityReturn(intent.role,intent.returnTo),browserGeneration:this.generation(intent.browserId),browserNonceHash:sha256(browserNonce),nonce,verifier,expires:this.now()+identityIntentMs})
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search=new URLSearchParams({client_id:this.config.clientId,redirect_uri:this.config.redirectUri,response_type:'code',scope:'openid profile',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'}).toString()
  return {authorizationUrl:url.toString(),browserNonce}
 }

 /** One-shot: success, cancel and failure all consume the state. */
 async complete(state:unknown,code:unknown,browserNonce:unknown,error?:unknown){
  this.prune()
  const key=typeof state==='string'&&state.length<=200?sha256(state):''
  const intent=this.pending.get(key)
  if(!intent)throw new IdentityError('Google 登入已過期或無效，請重新登入','/')
  this.pending.delete(key)
  const proof=typeof browserNonce==='string'?Buffer.from(sha256(browserNonce)):Buffer.alloc(0),expected=Buffer.from(intent.browserNonceHash)
  if(proof.length!==expected.length||!timingSafeEqual(proof,expected))throw new IdentityError('登入要求不是由這個瀏覽器發起，請重新登入',intent.returnTo)
  if(intent.browserGeneration!==this.generation(intent.browserId))throw new IdentityError('登入期間已登出或切換身分，請重新登入',intent.returnTo)
  if(error!==undefined||typeof code!=='string'||!code||code.length>2048)throw new IdentityError('Google 登入已取消或未完成',intent.returnTo)
  const identity=await this.verify({code,verifier:intent.verifier,nonce:intent.nonce}).catch(()=>{throw new IdentityError('無法驗證 Google 身分，請重新登入',intent.returnTo)})
  return {intent,identity}
 }
 get size(){this.prune();return this.pending.size}
}
