import {useEffect,useRef,useState,type FormEvent} from 'react'
import {get,post,errorMessage} from '../api/request'
import {newRequestId} from '../api/request-id'

type Message={messageId:string;groupName:string;body:string;createdAt:number}

/** 007 student channel: signed with the verified group name; cleared by the server when the activity ends. */
export function Chat({id}:{id:string}){
  const [messages,setMessages]=useState<Message[]>([]),[open,setOpen]=useState(true),[text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const pending=useRef<string>(newRequestId())
  useEffect(()=>{let live=true
    const load=async()=>{try{const value=await get<{open:boolean;messages:Message[]}>(`/student/activities/${id}/chat`);if(live){setMessages(value.messages);setOpen(value.open)}}catch(e){if(live)setError(errorMessage(e))}}
    void load();const timer=setInterval(()=>void load(),2000);return()=>{live=false;clearInterval(timer)}
  },[id])
  async function send(event:FormEvent){
    event.preventDefault();const body=text.trim();if(!body||busy)return
    if(Array.from(body).length>200){setError('每則訊息最多200字');return}
    setBusy(true);setError('')
    try{const message=await post<Message>(`/student/activities/${id}/chat`,{requestId:pending.current,body});setMessages(previous=>previous.some(m=>m.messageId===message.messageId)?previous:[...previous,message]);setText('');pending.current=newRequestId()}
    catch(e){setError(errorMessage(e))}finally{setBusy(false)}
  }
  return <details className="teaching-card" open><summary>學生共用頻道</summary>
    {!open?<p className="muted">活動未在作答中，頻道已關閉；結束後訊息會清除。</p>:<>
      <ul className="activity-list" aria-live="polite">{messages.length?messages.map(m=><li key={m.messageId}><strong>{m.groupName}</strong>：{m.body}</li>):<li className="muted">還沒有訊息</li>}</ul>
      <form onSubmit={send} noValidate><label>訊息<input value={text} maxLength={200} onChange={e=>{setText(e.target.value);pending.current=newRequestId()}} placeholder="以組名發言，最多200字"/></label><button disabled={busy||!text.trim()}>{busy?'送出中…':'送出'}</button></form>
    </>}{error&&<p role="alert">{error}</p>}</details>
}
