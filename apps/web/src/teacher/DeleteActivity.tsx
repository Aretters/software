import {useRef,useState,type FormEvent,type KeyboardEvent} from 'react'
import {del,errorMessage} from '../api/request'

/** 007: permanent deletion. Cancel has the default focus, Escape cancels, and the activity name must be typed to confirm. */
export function DeleteActivity({id,name,onDeleted}:{id:string;name:string;onDeleted:()=>void}){
  const [open,setOpen]=useState(false),[typed,setTyped]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const requestId=useRef(crypto.randomUUID())
  const cancel=()=>{setOpen(false);setTyped('');setError('')}
  async function confirm(event:FormEvent){
    event.preventDefault();if(busy||typed.trim()!==name)return
    setBusy(true);setError('')
    try{await del(`/teacher/activities/${id}`,{requestId:requestId.current,confirmName:typed.trim()});onDeleted()}catch(e){setError(errorMessage(e));requestId.current=crypto.randomUUID()}finally{setBusy(false)}
  }
  if(!open)return <button type="button" className="secondary" onClick={()=>setOpen(true)}>刪除活動</button>
  return <section className="teaching-card" role="alertdialog" aria-labelledby="delete-title" onKeyDown={(e:KeyboardEvent)=>{if(e.key==='Escape')cancel()}}>
    <h4 id="delete-title">永久刪除「{name}」？</h4>
    <p>將刪除這場活動的所有小組、作答、批改、分數、聊天與同步紀錄，無法復原。Google 試算表內容不會被刪除。</p>
    <form onSubmit={confirm} noValidate><label>請輸入活動名稱確認<input value={typed} onChange={e=>setTyped(e.target.value)} disabled={busy}/></label>
      <button type="button" className="secondary" autoFocus onClick={cancel} disabled={busy}>取消</button>
      <button disabled={busy||typed.trim()!==name}>{busy?'刪除中…':'永久刪除'}</button></form>
    {error&&<p role="alert">{error}</p>}
  </section>
}
