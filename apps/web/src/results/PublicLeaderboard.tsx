import {useEffect,useState} from 'react'
type Scores={publicVersion:number;provisional:boolean;rows:{groupName:string;wagerScore:number;speedScore:number;totalScore:number;rank:number}[]}
export function PublicLeaderboard({id,role='student'}:{id:string;role?:'teacher'|'student'}){
  const [data,setData]=useState<Scores>(),[error,setError]=useState('')
  useEffect(()=>{
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,lastVersion=-1
    setData(undefined);setError('')
    async function update(){try{const response=await fetch(`/${role}/activities/${id}/leaderboard`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});const value=await response.json();if(!response.ok){if(!controller.signal.aborted&&(response.status===401||response.status===403||response.status===404||response.status===409))setData(undefined);throw Error(value.message??'無法取得成績')}if(!Array.isArray(value.rows)||typeof value.publicVersion!=='number')throw Error('成績資料格式不正確');if(!controller.signal.aborted&&value.publicVersion>=lastVersion){lastVersion=value.publicVersion;setData(value);setError('')}}catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'無法更新成績')}finally{if(!controller.signal.aborted)timer=setTimeout(()=>void update(),1000)}}
    void update();return()=>{controller.abort();if(timer)clearTimeout(timer)}
  },[id,role])
  return <section className="teaching-card"><h2>公用成績</h2><p>僅顯示已發布分數；沒有答案、下注內容或作答進度。</p>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p role="status">正在取得成績…</p>}{data&&<>{data.provisional&&<p role="status">暫定成績：仍有判定或搶答獎勵待確認。</p>}{data.rows.length===0?<p>尚無小組</p>:<table><thead><tr><th>名次</th><th>組別</th><th>押注分</th><th>搶答分</th><th>總分</th></tr></thead><tbody>{data.rows.map(row=><tr key={row.groupName}><td>{row.rank}</td><td>{row.groupName}</td><td>{row.wagerScore}</td><td>{row.speedScore}</td><td>{row.totalScore}</td></tr>)}</tbody></table>}</>}</section>
}
