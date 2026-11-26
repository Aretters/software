import {useRef,useState} from 'react'
import {del,errorMessage} from '../api/request'
import {ConfirmDialog} from '../ConfirmDialog'

/** 007: permanent deletion after a confirmation window (OpenSpec parity: 取消 is the default focus, Escape cancels, 確認刪除 deletes). */
export function DeleteActivity({id,name,onDeleted}:{id:string;name:string;onDeleted:()=>void}){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const requestId=useRef(crypto.randomUUID())
  const cancel=()=>{setOpen(false);setError('')}
  async function confirm(){
    if(busy)return
    setBusy(true);setError('')
    try{await del(`/teacher/activities/${id}`,{requestId:requestId.current,confirmed:true});onDeleted()}catch(e){setError(errorMessage(e));requestId.current=crypto.randomUUID()}finally{setBusy(false)}
  }
  return <>
    <button type="button" className="secondary" onClick={()=>setOpen(true)}>刪除活動</button>
    {open&&<ConfirmDialog title={`刪除搶答活動「${name}」？`} message="將永久刪除這場活動的所有小組、作答、批改、分數、聊天與同步紀錄，無法復原。Google 試算表內容不會被刪除。" busy={busy} error={error} onConfirm={()=>void confirm()} onCancel={cancel}/>}
  </>
}
