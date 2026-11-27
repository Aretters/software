import { ScoreBreakdown } from '../results/ScoreBreakdown';
import { useState, useRef } from 'react';
import type { View } from '../api/useActivityView';
import { post, put, errorMessage } from '../api/request';
export function ScoringControls({ id, view }: {
    id: string;
    view: View;
}) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
    const running = useRef(false), ids = useRef(new Map<string, string>());
    if (view.mode !== 'scoring-priority'||view.viewerRole==='assistant'&&view.rulesVersion!=='classroom-v1')
        return null;
    const current = view.rounds?.find(q => q.status === 'open'), next = view.rounds?.find(q => q.status === 'pending');
    async function run(path: string, body: Record<string, unknown>, method: 'POST' | 'PUT') {
        if (running.current)
            return;
        running.current = true;
        setBusy(true);
        setError('');
        setNotice('');
        const key = JSON.stringify([path, body]);
        let requestId = ids.current.get(key);
        if (!requestId) {
            requestId = crypto.randomUUID();
            ids.current.set(key, requestId);
        }
        try {
            const result = await (method === 'PUT' ? put : post)<{
                delta?: number;
            }>(path, { ...body, requestId });
            ids.current.delete(key);
            setNotice(result.delta !== undefined ? `本次分數變動 ${result.delta > 0 ? '+' : ''}${result.delta} 分` : '操作成功，正在同步最新題目');
        }
        catch (e) {
            setError(errorMessage(e));
        }
        finally {
            setBusy(false);
            running.current = false;
        }
    }
    return <section className="scoring-controls"><h2>逐題搶答與計分</h2>{view.exportStatus&&<p role="status">Google寫回正在處理或待查核，暫停改判。</p>}
 {view.viewerRole!=='assistant'&&(view.rulesVersion==='classroom-v1'&&view.openingMode==='all'&&view.phase==='answer'?<div className="question-close-actions">{view.units?.filter(u=>u.status==='open').map(u=><button key={u.id} disabled={busy} onClick={()=>void run(`/teacher/activities/${id}/units/close`,{unitId:u.id,expectedRevision:u.revision},'POST')}>關閉第{u.id}題</button>)}</div>:view.profile==='extended'&&view.phase==='answer'&&(()=>{const u=view.units?.find(u=>u.status==='open'),next=view.units?.find(u=>u.status==='pending');return u?<button disabled={busy} onClick={()=>void run(`/teacher/activities/${id}/units/close`,{unitId:u.id,expectedRevision:u.revision},'POST')}>關閉整組第 {u.id} 題</button>:next?<button disabled={busy} onClick={()=>void run(`/teacher/activities/${id}/units/open`,{unitId:next.id,expectedRevision:next.revision},'POST')}>開放整組第 {next.id} 題</button>:<p>所有題組已結束</p>})())}
 {view.viewerRole!=='assistant'&&view.profile!=='extended'&&view.phase === 'answer' && (current ? <><p>目前第 {current.questionNo} 題開放中。優先組共用前三秒，其餘組期滿可答。</p><button disabled={busy} onClick={() => void run(`/teacher/activities/${id}/rounds/close`, { questionNo: current.questionNo, expectedRevision: current.revision }, 'POST')}>關閉第 {current.questionNo} 題</button></> : next ? <><p>等待老師開放下一題</p><button disabled={busy} onClick={() => void run(`/teacher/activities/${id}/rounds/open`, { questionNo: next.questionNo, expectedRevision: next.revision }, 'POST')}>開放第 {next.questionNo} 題</button></> : <p>所有題目已關閉，可完成判分或結束活動。</p>)}
 <div className="group-scores">{view.groups?.map(group => <article className="group-score" key={group.id}><h3>{group.name} · 總分 {group.totalScore ?? 0}</h3>{view.rulesVersion==='classroom-v1'?<ScoreBreakdown wagerScore={group.wagerScore} speedScore={group.speedScore} pendingReason={group.submissions.some(s=>s.pendingSpeedReason)?'pending':null}/>:<p className="muted">連續未搶到：{group.missStreak ?? 0} 題</p>}
 {group.submissions.map(s => {
                const closed = view.rounds?.find(q => q.questionNo === s.questionNo)?.status === 'closed';
                const value = s.wager ?? 0, contribution = s.status === 'correct' ? value : s.status === 'incorrect' ? -value : 0;
                return <div className="judgment" key={s.questionNo}><p>第 {s.questionNo} 題：{s.answerText} · 下注 {value} 分 · {s.status === 'correct' ? '答對' : s.status === 'incorrect' ? '答錯' : '待判定'}</p>
 {closed ? <div className="judgment-buttons">{(view.profile==='extended'?['correct','incorrect','pending'] as const:['correct', 'incorrect'] as const).map(status => { const delta = (status === 'correct' ? value : status==='incorrect'?-value:0) - contribution; return <button className={status === 'correct' ? '' : 'secondary'} key={status} disabled={busy || Boolean(view.exportStatus) || s.status === status} onClick={() => void run(`/teacher/activities/${id}/judgments`, { groupId: group.id, questionNo: s.questionNo, status, expectedRevision: s.revision ?? 0 }, 'PUT')}>{status === 'correct' ? '判為答對' : status==='incorrect'?'判為答錯':'恢復待判定'}{view.rulesEdition===2?'':`（${delta > 0 ? '+' : ''}${delta || 0} 分）`}</button>; })}</div> : <small>關閉本題後才能判分</small>}{closed&&view.rulesEdition===2&&<small>題組整組計分：所有小題都判對才加押注分，任一小題判錯即扣押注分。</small>}</div>;
            })}</article>)}</div>
 {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
 </section>;
}
