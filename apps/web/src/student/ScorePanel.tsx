import {ScoreBreakdown} from '../results/ScoreBreakdown';
import type { View } from '../api/useActivityView';
const label = (status?: string) => status === 'correct' ? '答對' : status === 'incorrect' ? '答錯' : '待判定';
export function ScorePanel({ view }: {
    view?: View;
}) {
    if (view?.mode !== 'scoring-priority')
        return null;
    if(view.rulesVersion==='classroom-v1')return <aside className="score-panel" aria-label="本組分數"><h2>本組已發布成績</h2><ScoreBreakdown wagerScore={view.wagerScore} speedScore={view.speedScore} pendingReason={view.submissions?.some(s=>s.pendingSpeedReason)?'pending':null}/></aside>;
    return <aside className="score-panel" aria-label="本組分數"><h2>本組總分 <strong>{view.totalScore ?? 0}</strong></h2>
 {view.submissions?.map(s => <p key={s.questionNo}>第 {s.questionNo} 題 · 下注 {s.wager} 分 · {label(s.status)}{s.status !== 'pending' && s.delta !== undefined ? `（${s.delta > 0 ? '+' : ''}${s.delta}）` : ''}</p>)}
 {(view.scoreEntries?.length ?? 0) > 0 && <details><summary>查看分數變動</summary><ol>{view.scoreEntries?.map(e => <li key={e.questionNo + ':' + e.revision}>第 {e.questionNo} 題：{e.delta > 0 ? '+' : ''}{e.delta} 分（第 {e.revision} 次判定）</li>)}</ol></details>}
 </aside>;
}
