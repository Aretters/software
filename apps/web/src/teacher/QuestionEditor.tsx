import {useEffect,useState,useRef,type FormEvent} from 'react'
import {get,post,put,errorMessage} from '../api/request'
import type {View} from '../api/useActivityView'
export type TeachingQuestion={questionNo:string;unitId:string;ordinal:number;content:string;kind:'short'|'single-choice'|'multiple-choice';revision:number;options:{optionId:string;text:string}[];correctOptionId?:string|null;correctOptionIds?:string[];referenceAnswer?:string|null;sheetUseReference?:boolean;status?:string|null}

export function QuestionEditor({id,view,referenceOnly=false}:{id:string;view:View;referenceOnly?:boolean}){
  const [questions,setQuestions]=useState<TeachingQuestion[]>([]),[cursor,setCursor]=useState<string|null>(null),[questionNo,setQuestionNo]=useState('1'),[content,setContent]=useState(''),[kind,setKind]=useState<'short'|'single-choice'|'multiple-choice'>('short'),[correctSet,setCorrectSet]=useState<number[]>([]),[options,setOptions]=useState('選項一\n選項二'),[correct,setCorrect]=useState(''),[reference,setReference]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [loading,setLoading]=useState(true)
  const selectedRevision=useRef<{questionNo:string;revision:number}|undefined>(undefined)
  const intents=useRef(new Map<string,string>()),optionIds=useRef(new Map<string,string[]>())
  useEffect(()=>{let alive=true;setLoading(true);void get<{items:TeachingQuestion[];nextCursor:string|null}>(`/teacher/activities/${id}/questions`).then(v=>{if(alive){setQuestions(v.items);setCursor(v.nextCursor)}}).catch(e=>{if(alive)setError(errorMessage(e))}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[id,view.activityRevision,view.resultRevision,view.publicVersion])
  function select(q:TeachingQuestion){selectedRevision.current={questionNo:q.questionNo,revision:q.revision};setQuestionNo(q.questionNo);setContent(q.content.trim()?q.content:'');setKind(q.kind);setOptions(q.options.map(o=>o.text).join('\n'));setCorrect(String(q.options.findIndex(o=>o.optionId===q.correctOptionId)));setCorrectSet(q.options.flatMap((o,i)=>q.correctOptionIds?.includes(o.optionId)?[i]:[]));setReference(q.referenceAnswer??'');setNotice('');setError('')}
  async function reload(){const list=await get<{items:TeachingQuestion[];nextCursor:string|null}>(`/teacher/activities/${id}/questions`);setQuestions(list.items);setCursor(list.nextCursor)}
  async function bulk(count:number){
    setBusy(true);setError('');setNotice('')
    try{const result=await post<{created:number}>(`/teacher/activities/${id}/questions/bulk`,{count,expectedRevision:view.activityRevision??0,requestId:crypto.randomUUID()});await reload();setNotice(`已建立 ${result.created} 題`)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}
  }
  async function toggleWager(unitId:string,revision:number,wagerEnabled:boolean){
    setBusy(true);setError('');setNotice('')
    try{await put(`/teacher/activities/${id}/units/${encodeURIComponent(unitId)}/wager`,{wagerEnabled,expectedRevision:revision,requestId:crypto.randomUUID()});setNotice(wagerEnabled?`第${unitId}題已開放押注`:`第${unitId}題已關閉押注`)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}
  }
  async function toggleSheet(q:TeachingQuestion,useReference:boolean){
    setBusy(true);setError('');setNotice('')
    try{await put(`/teacher/activities/${id}/questions/${encodeURIComponent(q.questionNo)}/sheet-reference`,{useReference,expectedRevision:q.revision,requestId:crypto.randomUUID()});await reload();setNotice(useReference?'學習單將改寫為老師答案':'學習單恢復為最快未判錯的答案')}catch(e){setError(errorMessage(e))}finally{setBusy(false)}
  }
  async function save(event:FormEvent){
    event.preventDefault();if(busy)return;setError('');setNotice('')
    const existing=questions.find(q=>q.questionNo===questionNo),match=/^([1-9]\d*)(?:（([1-9]\d*)）)?$/.exec(questionNo)
    const blankAllowed=view.rulesEdition===2
    if(!match||!referenceOnly&&((!blankAllowed&&!content.trim())||Array.from(content.trim()).length>2000)||Array.from(reference).length>2000){setError(blankAllowed?'請檢查題號、題文（最多2000字，可留空）與參考答案（最多2000字）':'請檢查題號、題文（1至2000字）與參考答案（最多2000字）');return}
    const texts=options.split('\n').map(t=>t.trim())
    if(!referenceOnly&&kind==='multiple-choice'&&(texts.length<2||texts.length>8||texts.some(t=>!t||Array.from(t).length>200)||new Set(texts).size!==texts.length||!correctSet.length||correctSet.some(i=>i>=texts.length))){setError('多選請輸入2至8個不同選項，每項最多200字，並至少勾選一個正解');return}
    if(!referenceOnly&&kind==='single-choice'&&(texts.length<2||texts.length>8||texts.some(t=>!t||Array.from(t).length>200)||new Set(texts).size!==texts.length||correct===''||Number(correct)<0||Number(correct)>=texts.length)){setError('單選請輸入2至8個不同選項，每項最多200字，並選擇唯一正解');return}
    const optionKey=JSON.stringify([id,questionNo,texts]);if(!optionIds.current.has(optionKey))optionIds.current.set(optionKey,texts.map((_,i)=>existing?.options[i]?.optionId??crypto.randomUUID()));const choices=texts.map((text,i)=>({text,optionId:optionIds.current.get(optionKey)![i]}))
    const body=referenceOnly?{referenceAnswer:reference,expectedRevision:(selectedRevision.current?.questionNo===questionNo?selectedRevision.current.revision:existing?.revision)??0}:{questionNo,unitId:match[1],ordinal:existing?.ordinal??Math.max(0,view.questions.indexOf(questionNo)===-1?view.questions.length:view.questions.indexOf(questionNo)),content:content.trim(),kind,referenceAnswer:reference,...(kind==='single-choice'?{options:choices,correctOptionId:choices[Number(correct)]?.optionId}:kind==='multiple-choice'?{options:choices,correctOptionIds:correctSet.map(i=>choices[i].optionId)}:{}),expectedRevision:(selectedRevision.current?.questionNo===questionNo?selectedRevision.current.revision:existing?.revision)??view.activityRevision??0}
    let path=`/teacher/activities/${id}/questions`,method=post
    if(existing||referenceOnly){path+=`/${encodeURIComponent(questionNo)}${referenceOnly?'/reference':''}`;method=put;if('questionNo'in body)delete (body as Partial<typeof body>).questionNo}
    const key=JSON.stringify([path,body]);if(!intents.current.has(key))intents.current.set(key,crypto.randomUUID())
    setBusy(true)
    try{await method(path,{...body,requestId:intents.current.get(key)});intents.current.delete(key);setNotice(referenceOnly?'參考答案已保存，分數與Sheet均不改動':'題目已保存');const list=await get<{items:TeachingQuestion[];nextCursor:string|null}>(`/teacher/activities/${id}/questions`);setQuestions(list.items);setCursor(list.nextCursor);const saved=list.items.find(q=>q.questionNo===questionNo);if(saved)selectedRevision.current={questionNo,revision:saved.revision}}catch(e){setError(errorMessage(e))}finally{setBusy(false)}
  }
  return <section className="teaching-card"><h3>{referenceOnly?'參考答案':'題目編輯'}</h3><p>題組使用全形題號，例如 1（1）、1（2）。手動題不會寫入任意試算表格。若要串接試算表，請先匯入講義，再補題文。</p>
    {loading&&<p role="status">正在載入題目…</p>}{!loading&&questions.length===0&&<p>尚無完整題目；匯入的題號也需要補題文與題型。</p>}
    <div className="question-pills">{view.questions.map(no=><button type="button" className="secondary" key={no} onClick={()=>{const q=questions.find(q=>q.questionNo===no);if(q)select(q);else{setQuestionNo(no);setContent('');setKind('short');setReference('')}}}>編輯 {no}</button>)}</div>
    {cursor&&<button type="button" onClick={()=>void get<{items:TeachingQuestion[];nextCursor:string|null}>(`/teacher/activities/${id}/questions?cursor=${encodeURIComponent(cursor)}`).then(v=>{setQuestions(q=>[...q,...v.items]);setCursor(v.nextCursor)}).catch(e=>setError(errorMessage(e)))}>載入更多題目</button>}
    <form onSubmit={save} noValidate><label>題號<input value={questionNo} onChange={e=>setQuestionNo(e.target.value)}/></label>
      {!referenceOnly&&<><label>題目內容<textarea value={content} onChange={e=>setContent(e.target.value)} maxLength={4000}/></label><label>題型<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="short">簡答</option><option value="single-choice">單選</option>{view.rulesEdition===2&&<option value="multiple-choice">多選</option>}</select></label>
      {kind==='multiple-choice'&&<><label>選項（每行一個）<textarea value={options} onChange={e=>setOptions(e.target.value)}/></label><fieldset><legend>正確選項（可複選，須全對才算答對）</legend>{options.split('\n').map((t,i)=><label className="check-label" key={i}><input type="checkbox" checked={correctSet.includes(i)} onChange={()=>setCorrectSet(s=>s.includes(i)?s.filter(x=>x!==i):[...s,i].sort((a,b)=>a-b))}/>{i+1}. {t}</label>)}</fieldset></>}
      {kind==='single-choice'&&<><label>選項（每行一個）<textarea value={options} onChange={e=>setOptions(e.target.value)}/></label><label>正確選項<select value={correct} onChange={e=>setCorrect(e.target.value)}><option value="">請選擇正解</option>{options.split('\n').map((t,i)=><option key={i} value={i}>{i+1}. {t}</option>)}</select></label></>}</>}
      <label>老師參考答案<textarea value={reference} onChange={e=>setReference(e.target.value)}/></label><button disabled={busy||loading}>{busy?'保存中…':'保存題目'}</button>
    </form>
    {referenceOnly&&view.rulesEdition===2&&view.syncAfterClose&&(()=>{const q=questions.find(q=>q.questionNo===questionNo);return q&&q.status==='closed'?<label className="check-label"><input type="checkbox" checked={Boolean(q.sheetUseReference)} disabled={busy||!q.referenceAnswer} onChange={e=>void toggleSheet(q,e.target.checked)}/>用老師答案更新學習單（寫入「參考答案（老師答案）」，不改分數）</label>:null})()}
    {!referenceOnly&&view.rulesEdition===2&&view.phase==='prepare'&&<form onSubmit={e=>{e.preventDefault();const count=Number(new FormData(e.currentTarget).get('count'));if(!Number.isInteger(count)||count<1||count>100)return setError('題數須為 1 至 100');void bulk(count)}} noValidate><label>快速建立題目（題號 1 到 N，簡答、題文留空，已存在的題號不變）<input name="count" type="number" min={1} max={100} defaultValue={5}/></label><button className="secondary" disabled={busy||loading}>快速建立</button></form>}
    {!referenceOnly&&view.rulesEdition===2&&view.phase==='prepare'&&(view.units?.length??0)>0&&<fieldset><legend>押注設定（逐題／題組）</legend>{view.units!.map(u=><label className="check-label" key={u.id}><input type="checkbox" checked={u.wagerEnabled!==false} disabled={busy} onChange={e=>void toggleWager(u.id,u.revision,e.target.checked)}/>第{u.id}題{u.kind==='group'?'（題組）':''}開放押注</label>)}</fieldset>}
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </section>
}
