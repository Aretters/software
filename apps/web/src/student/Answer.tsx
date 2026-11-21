import { BatchAnswer } from './BatchAnswer';
import { Countdown } from '../Countdown';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { errorMessage, post } from '../api/request';
import type { Submission, View } from '../api/useActivityView';
export function Answer({ id, questions, submissions, refresh, view, timeSync }: {
    id: string;
    questions: string[];
    submissions: Submission[];
    refresh: () => void;
    view?: View;
    timeSync?: {
        epoch: number;
        monotonic: number;
    };
}) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(''), [accepted, setAccepted] = useState<Submission[]>([]), [tick, setTick] = useState(0);
    const running = useRef(false);
    useEffect(() => { setAccepted([]); setError(''); }, [id]);
    useEffect(() => { const timer = setInterval(() => setTick(n => n + 1), 100); return () => clearInterval(timer); }, []);
    const scoring = view?.mode === 'scoring-priority', round = view?.currentRound;
    const now = timeSync ? timeSync.epoch + performance.now() - timeSync.monotonic : Date.now();
    const remaining = round?.priorityUntil ? Math.max(0, round.priorityUntil - now) : 0;
    const waiting = scoring && round?.status === 'open' && !round.eligible && remaining > 0;
    const visible = new Map([...accepted, ...submissions].map(s => [s.questionNo, s]));
    async function submit(event: FormEvent<HTMLFormElement>, questionNo: string) {
        event.preventDefault();
        if (running.current || visible.has(questionNo))
            return;
        if (scoring && (round?.status !== 'open' || round.questionNo !== questionNo || waiting)) {
            setError('請等待老師開題或優先作答結束');
            return;
        }
        const form = new FormData(event.currentTarget), answerText = String(form.get('answerText') ?? '').trim(), raw = form.get('wager');
        if (!answerText || Array.from(answerText).length > 512) {
            setError('請輸入 1 至 512 字的答案');
            return;
        }
        if (scoring && (typeof raw !== 'string' || !['0', '1', '2', '3'].includes(raw))) {
            setError('請選擇下注 0、1、2 或 3 分');
            return;
        }
        running.current = true;
        setBusy(true);
        setError('');
        const wager = scoring ? Number(raw) : undefined;
        try {
            await post(`/student/activities/${id}/submissions`, { questionNo, answerText, ...(scoring ? { wager } : {}) });
            setAccepted(previous => [...previous, { questionNo, answerText, wager, status: 'pending', delta: 0 }]);
            refresh();
        }
        catch (e) {
            setError(errorMessage(e));
        }
        finally {
            setBusy(false);
            running.current = false;
        }
    }
    const openQuestions = scoring ? (round?.status === 'open' && !waiting ? [round.questionNo] : []) : questions;
    if(view?.profile==='extended')return <><Countdown deadlineAt={view.deadlineAt} timeSync={timeSync}/><BatchAnswer key={id+':'+view.currentUnit?.id} id={id} unit={view.currentUnit} submissions={submissions} refresh={refresh} now={now} deadlineAt={view.deadlineAt}/></>;
    return <section data-clock-tick={tick}>
 <h2>作答中</h2>
    {view?.mode==='legacy'&&<p className="muted">歷史活動沿用原作答流程，不提供下注與優先權。</p>}
 {scoring && round?.status !== 'open' && <p role="status">本題尚未開放或已關閉，等待老師開放下一題。</p>}
 {waiting && <p role="status">其他組優先作答中，請等待 {Math.ceil(remaining / 1000)} 秒。</p>}
 {scoring && round?.status === 'open' && round.eligible && remaining > 0 && <p role="status">本組有優先作答機會，剩餘 {Math.ceil(remaining / 1000)} 秒。</p>}
 {Array.from(visible.values()).map(s => <p key={s.questionNo}>第 {s.questionNo} 題 · 本組已送出：{s.answerText}{scoring ? ` · 下注 ${s.wager} 分（已鎖定）` : ''}</p>)}
 {openQuestions.filter(q => !visible.has(q)).map(questionNo => <form key={questionNo} onSubmit={event => submit(event, questionNo)} noValidate>
 <label>第 {questionNo} 題<input name="answerText" maxLength={512}/></label>
 {scoring && <label>信心下注<select name="wager" defaultValue=""><option value="" disabled>請選擇下注分數</option>{[0, 1, 2, 3].map(n => <option key={n} value={n}>{n} 分</option>)}</select><small>答對加下注分，答錯扣下注分，未判定暫不計分。</small></label>}
 <button disabled={busy}>送出第 {questionNo} 題</button></form>)}
 {error && <p role="alert">{error}</p>}
 </section>;
}
