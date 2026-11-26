import {useEffect,useState,type FormEvent} from 'react'
import {get,post,errorMessage} from '../api/request'
import type {View} from '../api/useActivityView'
import type {TeachingQuestion} from '../teacher/QuestionEditor'
import {draftKey,loadDraft,saveDraft,removeDraft,type AnswerDraft,type DraftAnswer} from '../api/draft-store'
import {newRequestId} from '../api/request-id'
import {formatRemaining} from '../Countdown'

export function QuestionAnswer({id,view,groupId,generation,timeSync}:{id:string;view:View;groupId:string;generation:string;timeSync?:{epoch:number;monotonic:number}}){
  const [questions,setQuestions]=useState<TeachingQuestion[]>([]),[unitId,setUnitId]=useState(''),[draft,setDraft]=useState<AnswerDraft>(()=>({version:1,requestId:newRequestId(),answers:{}})),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[now,setNow]=useState(Date.now)
  const unit=view.units?.find(u=>u.id===unitId)??view.units?.find(u=>u.status==='open')??view.units?.[0]
  const children=questions.filter(q=>q.unitId===unit?.id),definition=children.map(q=>`${q.questionNo}:${q.revision}`).join('|')
  const key=unit&&children.length===unit.questionNos.length?draftKey(id,groupId,generation,unit.id,definition):''
  const accepted=Boolean(unit&&unit.questionNos.every(q=>view.submissions?.some(s=>s.questionNo===q)))
  const windowSignature=view.units?.map(u=>`${u.id}:${u.status}`).join('|')??''
  // 007 rule edition 2: one wager per question group, optional wagering, multiple choice and a per-unit countdown.
  const second=view.rulesEdition===2,wagerEnabled=unit?.wagerEnabled!==false,head=children[0]?.questionNo
  useEffect(()=>{const controller=new AbortController();setQuestions([]);async function load(){try{const all:TeachingQuestion[]=[];let cursor:string|null=null;do{const response:Response=await fetch(`/student/activities/${id}/questions?limit=50${cursor?'&cursor='+encodeURIComponent(cursor):''}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});const value:{items:TeachingQuestion[];nextCursor:string|null;message?:string}=await response.json();if(!response.ok)throw Error(value.message??'無法讀取題目');all.push(...value.items);cursor=value.nextCursor}while(cursor);if(!controller.signal.aborted)setQuestions(all)}catch(e){if(!controller.signal.aborted)setError(errorMessage(e))}}void load();return()=>controller.abort()},[id,windowSignature])
  useEffect(()=>{if(!key)return;setLocked(accepted);setError('');setNotice('');try{if(accepted){removeDraft(sessionStorage,key);return}const saved=loadDraft(sessionStorage,key);setDraft(saved.draft??{version:1,requestId:newRequestId(),answers:{}});if(saved.error)setError(saved.error)}catch{setError('此瀏覽器無法儲存草稿，目前仍可作答')}},[key,accepted])
  useEffect(()=>{const timer=setInterval(()=>setNow(timeSync?timeSync.epoch+performance.now()-timeSync.monotonic:Date.now()),250);return()=>clearInterval(timer)},[timeSync])
  function change(questionNo:string,value:Partial<DraftAnswer>){setDraft(previous=>{const next:AnswerDraft={version:1,requestId:newRequestId(),answers:{...previous.answers,[questionNo]:{...previous.answers[questionNo],...value}}};if(key)try{const message=saveDraft(sessionStorage,key,next);if(message)setError(message)}catch{setError('草稿無法儲存，目前答案仍保留')}return next})}
  const toggle=(questionNo:string,optionId:string)=>{const current=draft.answers[questionNo]?.optionIds??[];change(questionNo,{optionIds:current.includes(optionId)?current.filter(o=>o!==optionId):[...current,optionId]})}
  async function submit(event:FormEvent){
    event.preventDefault();if(busy||locked||!unit||!key)return
    const unitWager=wagerEnabled?draft.answers[head??'']?.wager:0
    const answers:{questionNo:string;answerText?:string;optionId?:string;optionIds?:string[];wager?:number}[]=children.map(q=>({questionNo:q.questionNo,...(q.kind==='multiple-choice'?{optionIds:draft.answers[q.questionNo]?.optionIds??[]}:q.kind==='single-choice'?{optionId:draft.answers[q.questionNo]?.optionId}:{answerText:draft.answers[q.questionNo]?.answerText?.trim()}),wager:second?unitWager:draft.answers[q.questionNo]?.wager}))
    if(answers.some((a,i)=>a.wager===undefined||(children[i].kind==='multiple-choice'?!a.optionIds?.length:children[i].kind==='single-choice'?!a.optionId:!a.answerText||Array.from(a.answerText).length>512))){setError(second?(wagerEnabled?'請填完每小題，並選擇本題組下注0至3分':'請填完每小題'):'請填完每小題，並為每題選擇0至3分下注');return}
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
  const unitDeadline=second&&unit?.status==='open'&&unit.deadlineAt?unit.deadlineAt:null
  const deadlineReached=(view.deadlineAt!==null&&view.deadlineAt!==undefined&&now>=view.deadlineAt)||(unitDeadline!==null&&now>=unitDeadline)
  const references=second?questions.filter(q=>q.referenceAnswer):[]
  const wagerSelect=(questionNo:string,label:string)=><label>{label}<select value={draft.answers[questionNo]?.wager??''} onChange={e=>change(questionNo,{wager:e.target.value===''?undefined:Number(e.target.value)})}><option value="">請選擇</option>{[0,1,2,3].map(n=><option value={n} key={n}>{n}分</option>)}</select></label>
  return <section className="teaching-card"><h2>本組作答</h2>{view.openingMode==='all'&&<label>選擇題組<select value={unit?.id??''} onChange={e=>setUnitId(e.target.value)}>{view.units?.map(u=><option value={u.id} key={u.id}>第{u.id}題（{u.status==='open'?'開放中':u.status==='closed'?'已關閉':'未開放'}）</option>)}</select></label>}
    {unitDeadline!==null&&<p className="countdown" role="timer" aria-live="off">{now<unitDeadline?<>本題剩餘 <strong>{formatRemaining(unitDeadline-now)}</strong></>:'本題時間到，等待系統關題…'}</p>}
    {!unit||unit.status!=='open'?<p role="status">等待老師開題，已關題不能補交。</p>:!key?<p role="status">正在讀取題目…</p>:locked||accepted?<p role="status">本組已提交第{unit.id}題，其他同學不能重複送出。</p>:<form onSubmit={submit} noValidate>{children.map(q=>{const value=draft.answers[q.questionNo]??{};return <fieldset key={q.questionNo} disabled={busy}><legend>{q.content.trim()?`第${q.questionNo}題：${q.content}`:`第${q.questionNo}題`}</legend>
      {q.kind==='multiple-choice'?<>{q.options.map(o=><label className="check-label" key={o.optionId}><input type="checkbox" checked={Boolean(value.optionIds?.includes(o.optionId))} onChange={()=>toggle(q.questionNo,o.optionId)}/>{o.text}</label>)}<p className="muted">多選題：須選出全部正確選項才算答對</p></>
      :q.kind==='single-choice'?q.options.map(o=><label className="check-label" key={o.optionId}><input type="radio" name={`answer-${q.questionNo}`} checked={value.optionId===o.optionId} onChange={()=>change(q.questionNo,{optionId:o.optionId})}/>{o.text}</label>)
      :<label>答案<textarea value={value.answerText??''} onChange={e=>change(q.questionNo,{answerText:e.target.value})}/></label>}
      {!second&&wagerSelect(q.questionNo,'本小題下注')}</fieldset>})}
      {second&&head&&(wagerEnabled?<>{wagerSelect(head,children.length>1?'本題組下注':'本題下注')}{children.length>1&&<p className="muted">題組只押一次：全部答對加押注分，任一小題答錯扣押注分。</p>}</>:<p className="muted">本題不押注，答對仍可獲得搶答分。</p>)}
      {priorityWaiting&&<p role="status">目前是最低分組優先的3秒，請稍候。</p>}<button disabled={busy||priorityWaiting||deadlineReached}>{busy?'正在對帳並送出…':'整份題組送出'}</button></form>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
    {references.length>0&&<details><summary>老師參考答案（已關閉的題目）</summary><ul>{references.map(q=><li key={q.questionNo}>第{q.questionNo}題：{q.referenceAnswer}</li>)}</ul></details>}</section>
}
