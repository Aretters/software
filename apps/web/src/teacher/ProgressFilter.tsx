import {useState,useEffect} from 'react'
import type {View} from '../api/useActivityView'
import {useResult} from '../results/useResult'
import {GradingBatch} from './GradingBatch'
type Progress={selectedQuestion:string;groupCount:number;submittedGroupCount:number;answers:{groupId:string;groupName:string;answerText:string;receiptSeq:number;judgmentRevision:number;status:string;elapsedMs?:number|null}[]}
export function ProgressFilter({id,view}:{id:string;view:View}){
  const [choice,setChoice]=useState(''),questionNo=choice||view.currentRound?.questionNo||view.questions[0]
  useEffect(()=>setChoice(''),[id])
  const {data,error}=useResult<Progress>(questionNo?`/teacher/activities/${id}/progress?questionNo=${encodeURIComponent(questionNo)}`:undefined,(view.activityRevision??0)+(view.resultRevision??0))
  return <section className="teaching-card"><h3>目前題目進度</h3><label>選擇題目／小題<select value={questionNo??''} onChange={e=>setChoice(e.target.value)}>{view.questions.map(q=><option key={q} value={q}>第{q}題</option>)}</select></label><p>切換只會篩選老師畫面，不會開關學生題目。</p>{data?<p>目前共 {data.groupCount} 組，完成 {data.submittedGroupCount} 組。</p>:<p role="status">正在取得進度…</p>}{questionNo&&<GradingBatch key={questionNo} id={id} questionNo={questionNo} answers={data?.answers??[]} closed={view.rounds?.find(q=>q.questionNo===questionNo)?.status==='closed'} revision={view.resultRevision??0}/>} {error&&<p role="alert">{error}</p>}</section>
}
