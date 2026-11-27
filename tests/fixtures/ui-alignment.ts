/** [010-UI] Test identities are independent of URL destinations. No production secrets. */
export const roles=['owner','ta','student','admin','anonymous'] as const
export const phases=['prepare','answer','results'] as const
export const editions=['legacy','extended','classroom-1','classroom-2'] as const
export function deferred<T>(){
  let resolve!:(value:T)=>void,reject!:(reason:unknown)=>void
  const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no})
  return {promise,resolve,reject}
}
export function verifiedContext(pathRole:'teacher'|'student',session?:{role:'teacher'|'student';authKind:'google'|'legacy-teacher'|'activity-session';groupId?:string},activity?:{phase:typeof phases[number];rulesEdition?:1|2}){
  if(!session||session.role!==pathRole)return {role:pathRole,authKind:'anonymous' as const}
  return {role:pathRole,authKind:session.authKind,groupId:session.groupId,phase:activity?.phase,rulesEdition:activity?.rulesEdition}
}
export const requestCounter=()=>({reads:0,writes:0,record(method='GET'){if(method==='GET')this.reads++;else this.writes++}})
