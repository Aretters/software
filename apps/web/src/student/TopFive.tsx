import {useEffect,useState} from 'react'
import {get,errorMessage} from '../api/request'

type Row={rank:number;groupName:string;totalScore:number}

/** 007: this activity's top five by published total — rank, group name and total only. Students see it open, teachers collapsed. */
export function TopFive({id,role,publicVersion}:{id:string;role:'student'|'teacher';publicVersion?:number}){
  const [rows,setRows]=useState<Row[]|null>(null),[provisional,setProvisional]=useState(false),[error,setError]=useState('')
  useEffect(()=>{let live=true
    const load=async()=>{try{const value=await get<{rows:Row[];provisional:boolean}>(`/${role}/activities/${id}/top-five`);if(live){setRows(value.rows);setProvisional(value.provisional);setError('')}}catch(e){if(live)setError(errorMessage(e))}}
    void load();const timer=setInterval(()=>void load(),5000);return()=>{live=false;clearInterval(timer)}
  },[id,role,publicVersion])
  const body=error?<p role="alert">{error}</p>:!rows?<p role="status">正在取得前五名…</p>:!rows.length?<p className="muted">尚無小組</p>:<><table><thead><tr><th>名次</th><th>組別</th><th>總分</th></tr></thead><tbody>{rows.map(r=><tr key={r.groupName}><td>{r.rank}</td><td>{r.groupName}</td><td>{r.totalScore}</td></tr>)}</tbody></table>{provisional&&<p className="muted">暫定成績：仍有判定待確認。</p>}<p className="muted">只計入已關閉題目的已公布分數。</p></>
  return <details className="teaching-card" open={role==='student'}><summary>本場前五名</summary>{body}</details>
}
