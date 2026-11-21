import { ExtendedResults } from '../results/ExtendedResults';
import { ScorePanel } from './ScorePanel';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useActivityView } from '../api/useActivityView';
import { Results } from './Results';
import { Answer } from './Answer';
import { errorMessage, post, get } from '../api/request';
type Joined = {
    activityId: string;
    groupName: string;
};
export function Join() {
    const [joined, setJoined] = useState<Joined>();
    const live = useActivityView('student', joined?.activityId);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(false);
    const running = useRef(false);
    useEffect(() => { let alive = true; void get<Joined>('/student/session').then(result => { if (alive && typeof result.activityId === 'string' && typeof result.groupName === 'string')
        setJoined(result); }).catch(() => { }).finally(() => { if (alive)
        setReady(true); }); return () => { alive = false; }; }, []);
    useEffect(() => { if (live.unauthorized) {
        setJoined(undefined);
        setError('加入狀態已過期，請重新加入');
    } }, [live.unauthorized]);
    async function join(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (running.current)
            return;
        const values = new FormData(event.currentTarget);
        const activityCode = String(values.get('activityCode')).trim();
        const groupName = String(values.get('groupName')).trim();
        setError('');
        if (!/^\d{6}$/.test(activityCode) || !groupName) {
            setError('請輸入 6 位活動代碼及組名');
            return;
        }
        running.current = true;
        setBusy(true);
        try {
            setJoined(await post<Joined>('/student/activities/join', { activityCode, groupName }));
        }
        catch (failure) {
            setError(errorMessage(failure));
        }
        finally {
            setBusy(false);
            running.current = false;
        }
    }
    if (!ready)
        return <p role="status">確認加入狀態…</p>;
    if (joined && live.view?.phase === 'results')
        return <><ScorePanel view={live.view}/><Results results={live.view.results ?? []} resolvedResults={live.view.resolvedResults}/><ExtendedResults id={joined.activityId} role="student" view={live.view}/></>;
    if (joined && live.view?.phase === 'answer')
        return <><ScorePanel view={live.view}/><Answer key={joined.activityId} id={joined.activityId} questions={live.view.questions} submissions={live.view.submissions ?? []} refresh={() => { }} view={live.view} timeSync={live.timeSync}/>{live.error && <p role="alert">{live.error}</p>}</>;
    if (joined)
        return <section><ScorePanel view={live.view}/><h2>{joined.groupName}</h2><p role="status">等待老師開始活動</p>{live.error && <p role="alert">{live.error}</p>}</section>;
    return <form onSubmit={join} noValidate>
    <h2>加入活動</h2>
    <p className="stage-hint">輸入老師提供的代碼。組名相同的同學會加入同一組。</p>
    <label>活動代碼<input name="activityCode" inputMode="numeric" maxLength={6} autoComplete="off"/></label>
    <label>組名<input name="groupName" maxLength={48}/></label>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy}>{busy ? '正在加入…' : '加入'}</button>
  </form>;
}
