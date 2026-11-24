/** Process-level hook: whether the activity owner currently holds a Sheets token. Set by main; defaults to "not authorized". */
let check:(teacherId:string)=>boolean=()=>false
export function setDisplayAuthorization(fn:(teacherId:string)=>boolean){check=fn}
export function displayAuthorized(teacherId:string){try{return check(teacherId)}catch{return false}}
