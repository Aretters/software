import {get,post,ApiError} from './request'
import {clearClassroomDrafts} from './draft-store'

export type Role='teacher'|'student'
export type HistoryItem={activityId:string;name?:string;activityName?:string;groupName?:string;membershipId?:string;phase:string;rulesVersion?:string|null}
export type HistoryPage={items:HistoryItem[];nextCursor:string|null}

/** Google history sign-in is separate from Sheets authorization: openid profile only, no token ever reaches the page. */
export async function startGoogleIdentity(role:Role,purpose:'login'|'teacher-link'|'group-bind',navigate:(url:string)=>void){
 const {authorizationUrl}=await post<{authorizationUrl:string}>(`/${role}/identity/google/start`,{purpose,returnTo:`/${role}?history=1`})
 if(!/^https:\/\/accounts\.google\.com\//.test(authorizationUrl))throw new Error('登入網址不正確，請重新整理後再試')
 navigate(authorizationUrl)
}
export const identityMe=(role:Role)=>get<{signedIn:boolean;displayName?:string|null;teacherLinked?:boolean}>(`/${role}/identity/me`)
export const historyPage=(role:Role,cursor?:string|null)=>get<HistoryPage>(`/${role}/history${cursor?`?cursor=${encodeURIComponent(cursor)}`:''}`)
export const historyDetail=<T,>(role:Role,activityId:string,membershipId?:string)=>get<T>(`/${role}/history/${encodeURIComponent(activityId)}${membershipId?`?membershipId=${membershipId}`:''}`)
export async function unlinkMembership(activityId:string,membershipId:string){
 const response=await fetch(`/student/history/${encodeURIComponent(activityId)}/memberships/${membershipId}`,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID()}),credentials:'same-origin'})
 const body=await response.json().catch(()=>undefined)
 if(!response.ok)throw new ApiError(body?.message??'無法解除綁定，請稍後再試',response.status,body?.code)
}
/** Logout clears local drafts; verified bindings stay on the server for the next sign-in. */
export async function identityLogout(role:Role){
 await post(`/${role}/identity/logout`,{})
 try{clearClassroomDrafts(sessionStorage)}catch{/* Storage may be unavailable. */}
}
const reasons:Record<string,string>={TEACHER_NOT_LINKED:'這個 Google 帳號尚未連結老師帳號，請先以老師帳號登入後按「連結 Google 帳號」',TEACHER_ALREADY_LINKED:'這個 Google 帳號或老師帳號已連結其他帳號',IDENTITY_MISMATCH:'目前登入的 Google 帳號與綁定時不同，請先登出歷史紀錄',GROUP_SESSION_REQUIRED:'加入狀態已失效（例如組密碼已重設），請重新加入後再綁定',VERSION_CONFLICT:'組密碼已變更，請重新加入後再綁定'}
/** Reads and removes the callback result from the address bar. */
export function takeIdentityResult(){
 const url=new URL(window.location.href),status=url.searchParams.get('identity'),reason=url.searchParams.get('reason')
 if(!status)return undefined
 url.searchParams.delete('identity');url.searchParams.delete('reason')
 try{window.history.replaceState(null,'',url.pathname+url.search)}catch{/* ignore */}
 return status==='ok'?{ok:true,message:'Google 登入完成'}:{ok:false,message:reasons[reason??'']??'Google 登入未完成，請重新登入'}
}
