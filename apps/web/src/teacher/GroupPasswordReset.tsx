import {useRef,useState,type FormEvent} from 'react'
import {post,errorMessage,ApiError} from '../api/request'
import {newRequestId} from '../api/request-id'
import type {View} from '../api/useActivityView'

export function GroupPasswordReset({id,groups}:{id:string;groups:NonNullable<View['groups']>}){
  const [selected,setSelected]=useState(''),[password,setPassword]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const pending=useRef<{groupId:string;revision:number;requestId:string}|undefined>(undefined),versions=useRef(new Map<string,number>())
  const group=groups.find(g=>g.id===selected)??groups[0]
  function clearIntent(){pending.current=undefined;setError('');setNotice('')}
  async function submit(event:FormEvent){event.preventDefault();if(busy||!group)return;setError('');setNotice('');const length=Array.from(password).length;if(length<6||length>64||!password.trim()||/\p{Cc}/u.test(password)||!confirmed){setError('請輸入6至64字新密碼，並確認會登出該組所有裝置');return}
    if(!pending.current)pending.current={groupId:group.id,revision:Math.max(group.credentialRevision??1,versions.current.get(group.id)??1),requestId:newRequestId()}
    const intent=pending.current;setBusy(true)
    try{const result=await post<{credentialRevision:number}>(`/teacher/activities/${id}/groups/${intent.groupId}/password-reset`,{newPassword:password,expectedCredentialRevision:intent.revision,requestId:intent.requestId});versions.current.set(intent.groupId,result.credentialRevision);pending.current=undefined;setPassword('');setConfirmed(false);setNotice('已重設組密碼，該組所有裝置須用新密碼重新加入；原答案與成績保留')}catch(e){if(e instanceof ApiError)pending.current=undefined;setError(errorMessage(e))}finally{setBusy(false)}
  }
  return <details className="teaching-card"><summary>重設組密碼</summary><p>只有本活動老師可操作。重設會立即登出該組全部裝置，請私下提供新密碼。</p>{!group?<p>尚無小組</p>:<form onSubmit={submit} noValidate><label>小組<select value={group.id} disabled={busy} onChange={e=>{clearIntent();setSelected(e.target.value);setPassword('');setConfirmed(false)}}>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label>新組密碼<input type="password" autoComplete="new-password" value={password} disabled={busy} onChange={e=>{clearIntent();setPassword(e.target.value)}}/></label><label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>確認登出該組所有裝置</label><button disabled={busy}>{busy?'重設中…':'重設組密碼'}</button></form>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</details>
}
