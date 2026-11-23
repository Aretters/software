import {useEffect,useState,type FormEvent} from 'react'
import {get,post,errorMessage} from '../api/request'
import type {View} from '../api/useActivityView'
import type {TeachingQuestion} from '../teacher/QuestionEditor'
import {draftKey,loadDraft,saveDraft,removeDraft,type AnswerDraft,type DraftAnswer} from '../api/draft-store'
import {newRequestId} from '../api/request-id'

export function QuestionAnswer({id,view,groupId,generation,timeSync}:{id:string;view:View;groupId:string;generation:string;timeSync?:{epoch:number;monotonic:number}}){
  const [questions,setQuestions]=useState<TeachingQuestion[]>([]),[unitId,setUnitId]=useState(''),[draft,setDraft]=useState<AnswerDraft>(()=>({version:1,requestId:newRequestId(),answers:{}})),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[now,setNow]=useState(Date.now)
  const unit=view.units?.find(u=>u.id===unitId)??view.units?.find(u=>u.status==='open')??view.units?.[0]
  const children=questions.filter(q=>q.unitId===unit?.id),definition=children.map(q=>`${q.questionNo}:${q.revision}`).join('|')
  const key=unit&&children.length===unit.questionNos.length?draftKey(id,groupId,generation,unit.id,definition):''
  const accepted=Boolean(unit&&unit.questionNos.every(q=>view.submissions?.some(s=>s.questionNo===q)))
  const windowSignature=view.units?.map(u=>`${u.id}:${u.status}`).join('|')??''
  useEffect(()=>{const controller=new AbortController();setQuestions([]);async function load(){try{const all:TeachingQuestion[]=[];let cursor:string|null=null;do{const response:Response=await fetch(`/student/activities/${id}/questions?limit=50${cursor?'&cursor='+encodeURIComponent(cursor):''}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});const value:{items:TeachingQuestion[];nextCursor:string|null;message?:string}=await response.json();if(!response.ok)throw Error(value.message??'無法讀取題目');all.push(...value.items);cursor=value.nextCursor}while(cursor);if(!controller.signal.aborted)setQuestions(all)}catch(e){if(!controller.signal.aborted)setError(errorMessage(e))}}void load();return()=>controller.abort()},[id,windowSignature])
  useEffect(()=>{if(!key)return;setLocked(accepted);setError('');setNotice('');try{if(accepted){removeDraft(sessionStorage,key);return}const saved=loadDraft(sessionStorage,key);setDraft(saved.draft??{version:1,requestId:newRequestId(),answers:{}});if(saved.error)setError(saved.error)}catch{setError('此瀏覽器無法儲存草稿，目前仍可作答')}},[key,accepted])
  useEffect(()=>{const timer=setInterval(()=>setNow(timeSync?timeSync.epoch+performance.now()-timeSync.monotonic:Date.now()),250);return()=>clearInterval(timer)},[timeSync])
  function change(questionNo:string,value:Partial<DraftAnswer>){setDraft(previous=>{const next:AnswerDraft={version:1,requestId:newRequestId(),answers:{...previous.answers,[questionNo]:{...previous.answers[questionNo],...value}}};if(key)try{const message=saveDraft(sessionStorage,key,next);if(message)setError(message)}catch{setError('草稿無法儲存，目前答案仍保留')}return next})}
  async function submit(event:FormEvent){
    event.preventDefault();if(busy||locked||!unit||!key)return
    const answers:{questionNo:string;answerText?:string;optionId?:string;wager?:number}[]=children.map(q=>({questionNo:q.questionNo,...(q.kind==='single-choice'?{optionId:draft.answers[q.questionNo]?.optionId}:{answerText:draft.answers[q.questionNo]?.answerText?.trim()}),wager:draft.answers[q.questionNo]?.wager}))
    if(answers.some((a,i)=>a.wager===undefined||(children[i].kind==='single-choice'?!a.optionId:!a.answerText||Array.from(a.answerText).length>512))){setError('請填完每小題，並為每題選擇0至3分下注');return}
    setBusy(true);setError('');setNotice('')
    try{
      const current=await get<View>(`/student/activities/${id}/view`)
      if(unit.questionNos.every(q=>current.submissions?.some(s=>s.questionNo===q))){setLocked(true);try{removeDraft(sessionStorage,key)}catch{};setNotice('本組已成功提交，已完成對帳');return}
      if(current.phase!=='answer'||current.units?.find(u=>u.id===unit.id)?.status!=='open'){setError('本題已關閉或活動已結束，不能補交草稿');return}
      await post(`/student/activities/${id}/batches`,{unitId:unit.id,requestId:draft.requestId,answers})
      setLocked(true);try{removeDraft(sessionStorage,key)}catch{};setNotice('整份題組已送出，等待老師關題與判定')
    }catch(e){setError(errorMessage(e)+'；答案仍保留，重試前會先確認是否已成功提交')}finally{setBusy(false)}
  }
  const priorityWaiting=Boolean(unit?.priorityUntil&&!unit.eligible&&unit.priorityUntil>now)
  const deadlineReached=view.deadlineAt!==null&&view.deadlineAt!==undefined&&now>=view.deadlineAt
  return <section className="teaching-card"><h2>本組作答</h2>{view.openingMode==='all'&&<label>選擇題組<select value={unit?.id??''} onChange={e=>setUnitId(e.target.value)}>{view.units?.map(u=><option value={u.id} key={u.id}>第{u.id}題（{u.status==='open'?'開放中':u.status==='closed'?'已關閉':'未開放'}）</option>)}</select></label>}
    {!unit||unit.status!=='open'?<p role="status">等待老師開題，已關題不能補交。</p>:!key?<p role="status">正在讀取題目…</p>:locked||accepted?<p role="status">本組已提交第{unit.id}題，其他同學不能重複送出。</p>:<form onSubmit={submit} noValidate>{children.map(q=>{const value=draft.answers[q.questionNo]??{};return <fieldset key={q.questionNo} disabled={busy}><legend>第{q.questionNo}題：{q.content}</legend>{q.kind==='single-choice'?q.options.map(o=><label className="check-label" key={o.optionId}><input type="radio" name={`answer-${q.questionNo}`} checked={value.optionId===o.optionId} onChange={()=>change(q.questionNo,{optionId:o.optionId})}/>{o.text}</label>):<label>答案<textarea value={value.answerText??''} onChange={e=>change(q.questionNo,{answerText:e.target.value})}/></label>}<label>本小題下注<select value={value.wager??''} onChange={e=>change(q.questionNo,{wager:e.target.value===''?undefined:Number(e.target.value)})}><option value="">請選擇</option>{[0,1,2,3].map(n=><option value={n} key={n}>{n}分</option>)}</select></label></fieldset>})}{priorityWaiting&&<p role="status">目前是最低分組優先的3秒，請稍候。</p>}<button disabled={busy||priorityWaiting||deadlineReached}>{busy?'正在對帳並送出…':'整份題組送出'}</button></form>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</section>
}
