export function ScoreBreakdown({wagerScore,speedScore,pendingReason,error}:{wagerScore?:number;speedScore?:number;pendingReason?:string|null;error?:string}) {
  if(error)return <p role="alert">{error}</p>
  if(wagerScore===undefined||speedScore===undefined)return <p role="status">正在取得成績…</p>
  return <div className="score-breakdown"><span>押注分：{wagerScore}</span> · <span>搶答分：{speedScore}</span> · <strong>合計：{wagerScore+speedScore}</strong>{pendingReason&&<p role="status">獎勵待確認；目前合計只包含已確定分數。</p>}</div>
}
