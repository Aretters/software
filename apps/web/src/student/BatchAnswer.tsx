import {useState,useRef,type FormEvent} from 'react';
import type {Unit,Submission} from '../api/useActivityView';
import {post,errorMessage} from '../api/request';
export function BatchAnswer({id,unit,submissions,refresh,now=Date.now(),deadlineAt}:{id:string;unit?:Unit;submissions:Submission[];refresh:()=>void;now?:number;deadlineAt?:number|null}){
 const [busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState('');const running=useRef(false),requests=useRef(new Map<string,string>());
 const locked=done||Boolean(unit?.questionNos.every(q=>submissions.some(s=>s.questionNo===q)));
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(running.current||!unit||locked||(deadlineAt!==null&&deadlineAt!==undefined&&now>=deadlineAt))return;const form=new FormData(e.currentTarget);const answers=unit.questionNos.map((questionNo,index)=>({questionNo,answerText:String(form.get('answer-'+index)??'').trim(),wager:form.get('wager-'+index)}));if(answers.some(a=>!a.answerText||Array.from(a.answerText).length>512||!['0','1','2','3'].includes(String(a.wager)))){setError('請填完所有小題，每題答案1至512字並選擇下注0至3分');return}
 const payload={unitId:unit.id,answers:answers.map(a=>({...a,wager:Number(a.wager)}))},key=JSON.stringify(payload);let requestId=requests.current.get(key);if(!requestId){requestId=crypto.randomUUID();requests.current.set(key,requestId)}
 running.current=true;setBusy(true);setError('');try{await post(`/student/activities/${id}/batches`,{...payload,requestId});setDone(true);refresh()}catch(e){setError(errorMessage(e))}finally{running.current=false;setBusy(false)}
 }
 if(!unit||unit.status!=='open')return <p role="status">請等待老師開放題組。</p>;
 const wait=!unit.eligible&&now<(unit.priorityUntil??0);
 return <section><h2>第 {unit.id} 題組</h2>{deadlineAt!==null&&deadlineAt!==undefined&&now>=deadlineAt?<p role="status">時間已到，不能再送答，等待伺服器結果。</p>:locked?<p role="status">本組整組答案已送出，各題下注已鎖定。</p>:wait?<p role="status">其他組優先作答中，請等待 {Math.ceil(((unit.priorityUntil??0)-now)/1000)} 秒。</p>:<form onSubmit={submit} noValidate>{unit.questionNos.map((q,i)=><fieldset key={q} disabled={busy}><legend>第 {q} 題</legend><label>答案<input name={'answer-'+i}/></label><label>信心下注<select name={'wager-'+i} defaultValue=""><option value="" disabled>請選擇</option>{[0,1,2,3].map(n=><option key={n} value={n}>{n} 分</option>)}</select></label></fieldset>)}<button disabled={busy}>整組一起送出</button></form>}{error&&<p role="alert">{error}</p>}</section>;
}
