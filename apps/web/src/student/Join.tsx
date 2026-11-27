import {StudentWorkspace} from './StudentWorkspace';
import {clearClassroomDrafts} from '../api/draft-store';
import { GroupAccess } from './GroupAccess';
import { QuestionAnswer } from './QuestionAnswer';
import { TopFive } from './TopFive';
import { Chat } from './Chat';
import { PublicLeaderboard } from '../results/PublicLeaderboard';
import { ExtendedResults } from '../results/ExtendedResults';
import { ScorePanel } from './ScorePanel';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useActivityView } from '../api/useActivityView';
import { Results } from './Results';
import { Answer } from './Answer';
import { errorMessage, post, get } from '../api/request';
export type Joined = {
    courseId?:string|null;
    groupId?:string;localGeneration?:string;
    activityId: string;
    groupName: string;
};
export function Join({verified,standalone=false}:{verified?:Joined;standalone?:boolean}={}) {
    const [joined, setJoined] = useState<Joined|undefined>(verified);
    const live = useActivityView('student', joined?.activityId);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(Boolean(verified));
    const running = useRef(false);
    useEffect(() => { if(verified)return; let alive = true; void get<Joined>('/student/session').then(result => { if (alive && typeof result.activityId === 'string' && typeof result.groupName === 'string'&&(!standalone||result.courseId===null))
        setJoined(result); }).catch(() => { }).finally(() => { if (alive)
        setReady(true); }); return () => { alive = false; }; }, [verified,standalone]);
    useEffect(() => { if (live.unauthorized) {
        setJoined(undefined);try{clearClassroomDrafts(sessionStorage)}catch{}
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
            setJoined(await post<Joined>('/student/activities/join', { activityCode, groupName,...(values.get('groupPassword')?{groupPassword:String(values.get('groupPassword')),confirmCreate:values.get('confirmCreate')==='on'}:{}) }));
        }
        catch (failure) {
            setError(errorMessage(failure));
        }
        finally {
            setBusy(false);
            running.current = false;
        }
    }
    const controls=joined&&<button className="secondary" disabled={busy} onClick={()=>{void (async()=>{if(running.current)return;running.current=true;setBusy(true);try{await post('/student/logout',{});try{clearClassroomDrafts(sessionStorage)}catch{};setJoined(undefined);setError('')}catch(e){setError(errorMessage(e))}finally{running.current=false;setBusy(false)}})()}}>離開本組／切換小組</button>;
    if (!ready)
        return <p role="status">確認加入狀態…</p>;
    if (joined && live.view?.phase === 'results')
        return <StudentWorkspace groupName={joined.groupName} phase={live.view.phase} controls={controls} score={<ScorePanel view={live.view}/>}><Results results={live.view.results ?? []} resolvedResults={live.view.resolvedResults}/>{live.view.rulesEdition===2&&<PublicLeaderboard id={joined.activityId}/>}<ExtendedResults id={joined.activityId} role="student" view={live.view}/></StudentWorkspace>;
    if (joined && live.view?.phase === 'answer')
        return <StudentWorkspace groupName={joined.groupName} phase={live.view.phase} controls={controls} score={<ScorePanel view={live.view}/>}>{live.view.rulesVersion==='classroom-v1'?<QuestionAnswer key={joined.activityId} id={joined.activityId} view={live.view} groupId={joined.groupId??joined.groupName} generation={joined.localGeneration??'unknown'} timeSync={live.timeSync}/>:<Answer key={joined.activityId} id={joined.activityId} questions={live.view.questions} submissions={live.view.submissions ?? []} refresh={() => { }} view={live.view} timeSync={live.timeSync}/>} {live.view.rulesEdition===2&&<><TopFive id={joined.activityId} role="student" publicVersion={live.view.publicVersion}/><Chat id={joined.activityId}/></>}{live.view.rulesVersion==='classroom-v1'&&live.view.publicScoresEnabled&&<PublicLeaderboard id={joined.activityId}/>} {live.error && <p role="alert">{live.error}</p>}</StudentWorkspace>;
    if (joined)
        return <StudentWorkspace groupName={joined.groupName} phase={live.view?.phase} controls={controls} score={<ScorePanel view={live.view}/>}><p role="status">等待老師開始活動</p>{live.error && <p role="alert">{live.error}</p>}</StudentWorkspace>;
    if(verified)return <p role="alert">{error || "活動已離開，請返回重新選擇。"}</p>;
    return <form onSubmit={join} noValidate>
    <h2>加入活動</h2>
    <p className="stage-hint">輸入老師提供的代碼。組名相同的同學會加入同一組。</p>
    <label>活動代碼<input name="activityCode" inputMode="numeric" maxLength={6} autoComplete="off"/></label>
    <label>組名<input name="groupName" maxLength={48}/></label><GroupAccess/>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy}>{busy ? '正在加入…' : '加入'}</button>
  </form>;
}
