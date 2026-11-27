import {useEffect,useRef,useState} from 'react'
import {get,post,errorMessage} from '../api/request'
import {authorizeGoogle} from '../api/google'

type Item={questionNo:string;desiredRevision:number;lastVerifiedRevision:number|null;syncState:string;provisional:boolean}
export type DisplayStatusData={enabled:boolean;reservationRevision:number|null;released:boolean|null;desiredGeneration:number;processedGeneration:number;state:string;operationId:string|null;operationStatus:string|null;items:Item[]}

const labels:Record<string,string>={
 synced:'已同步',pending:'等待同步',
 'blocked-auth':'Google 授權失效：展示未同步，本地收件照常',
 'blocked-unknown':'寫入結果不明或答案格已被修改：已停止外部寫入，待查核',
 'blocked-capacity':'排隊中：其他活動正在同步',disabled:'已暫停',
}

/** Desired and verified versions stay separate: an older successful write never shows as the latest sync. */
export function DisplayStatus({id,interval=3000,readOnly=false}:{id:string;interval?:number;readOnly?:boolean}){
 const [status,setStatus]=useState<DisplayStatusData>(),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const generation=useRef(0)
 async function load(){
  const ticket=++generation.current
  try{const next=await get<DisplayStatusData>(`/teacher/activities/${id}/display-status`);if(ticket===generation.current){setStatus(next);setError('')}}
  catch(e){if(ticket===generation.current)setError(errorMessage(e))}
 }
 useEffect(()=>{setStatus(undefined);void load();const timer=setInterval(()=>void load(),interval);return()=>{generation.current++;clearInterval(timer)}},[id,interval])
 async function act(action:()=>Promise<string>){if(busy)return;setBusy(true);setError('');setNotice('');try{setNotice(await action());await load()}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
 if(!status)return error?<p role="alert">{error}</p>:null
 if(!status.enabled)return null
 const paused=status.items.length>0&&status.items.every(i=>i.syncState==='disabled')
 const unknown=status.operationStatus==='unknown'
 return <section className="teaching-card" aria-label="即時展示狀態">
  <h3>試算表即時展示</h3>
  <p className="muted">展示中的答案標「[待確認]」時不是正式答案；正式結果以老師判對及結束後的正式寫回為準。</p>
  <p>{status.released?'已釋放分頁':paused?'展示已暫停':status.processedGeneration<status.desiredGeneration?`同步中（已確認第 ${status.processedGeneration} 版，最新第 ${status.desiredGeneration} 版）`:'展示已同步'}</p>
  <table><thead><tr><th>題號</th><th>狀態</th><th>版本</th></tr></thead><tbody>
   {status.items.map(i=><tr key={i.questionNo}><td>{i.questionNo}</td><td>{labels[i.syncState]??i.syncState}{i.provisional&&i.syncState!=='disabled'?'（待確認答案）':''}</td><td>期望 {i.desiredRevision}／已確認 {i.lastVerifiedRevision??'—'}</td></tr>)}
  </tbody></table>
  {!readOnly&&status.items.some(i=>i.syncState==='blocked-auth')&&<button className="secondary" disabled={busy} onClick={()=>void act(async()=>await authorizeGoogle()?'Google 授權完成，將自動重試同步':'')}>重新授權 Google 試算表</button>}
  {!readOnly&&unknown&&status.operationId&&<button className="secondary" disabled={busy} onClick={()=>void act(async()=>(await post<{message:string}>(`/teacher/activities/${id}/export-recovery`,{operationId:status.operationId,requestId:crypto.randomUUID()})).message)}>只讀查核展示寫入</button>}
  {!readOnly&&!paused&&!status.released&&<button disabled={busy||status.reservationRevision===null} onClick={()=>void act(async()=>{const r=await post<{draining:boolean}>(`/teacher/activities/${id}/display/pause`,{requestId:crypto.randomUUID(),expectedRevision:status.reservationRevision});return r.draining?'已暫停，進行中的寫入完成查證後才會停止':'展示已暫停，可以進行正式寫回'})}>暫停即時展示</button>}
  {!readOnly&&!status.released&&<button className="secondary" disabled={busy||status.reservationRevision===null} onClick={()=>void act(async()=>{await post(`/teacher/activities/${id}/display/release`,{requestId:crypto.randomUUID(),expectedRevision:status.reservationRevision});return '已釋放此分頁，其他活動可以使用'})}>釋放試算表分頁</button>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 </section>
}
