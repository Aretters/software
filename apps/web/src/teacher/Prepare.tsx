import { EndActivity } from './EndActivity';
import { DeleteActivity } from './DeleteActivity';
import {GroupPasswordReset} from './GroupPasswordReset';
import {clearClassroomDrafts} from '../api/draft-store';
import {CodeCopy} from './CodeCopy';
import {QuestionEditor} from './QuestionEditor';
import {ActivityRules} from './ActivityRules';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useActivityView } from '../api/useActivityView';
import { TeacherResults } from './Results';
import { Live } from './Live';
import { Auth, type Teacher } from './Auth';
import { errorMessage, post, get } from '../api/request';
import { authorizeGoogle, takeGoogleResult } from '../api/google';
import { Countdown } from '../Countdown';
import { TimerSetting } from './TimerSetting';
type Activity = {
    activityId: string;
    activityCode: string;
    name: string;
    phase: 'prepare' | 'answer' | 'results';
};
type Question = {
    questionNo: string;
    cell: string;
};
export function Prepare() {
    const [teacher, setTeacher] = useState<Teacher>(), [ready, setReady] = useState(false), [activity, setActivity] = useState<Activity>(), [activities, setActivities] = useState<Activity[]>([]);
    const [questions, setQuestions] = useState<Question[]>([]), [notice, setNotice] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const running = useRef(false), generation = useRef(0), pending = useRef<{
        name: string;
        rulesVersion?:'classroom-v1';
        rulesEdition?:2;
        requestId: string;
    } | undefined>(undefined);
    const live = useActivityView('teacher', teacher ? activity?.activityId : undefined);
    useEffect(() => { if (live.unauthorized) {
        generation.current++;
        setTeacher(undefined);
        setActivity(undefined);
        setActivities([]);
        setQuestions([]);
    } }, [live.unauthorized]);
    function select(next?: Activity) {
        setActivity(next);
        setQuestions([]);
        setError('');
        const url = new URL(window.location.href);
        if (next)
            url.searchParams.set('activity', next.activityId);
        else
            url.searchParams.delete('activity');
        history.replaceState(null, '', url);
    }
    async function load(t: Teacher) {
        const epoch = ++generation.current;
        pending.current = undefined;
        setTeacher(t);
        setActivity(undefined);
        setQuestions([]);
        setActivities([]);
        const result = await get<{
            activities: Activity[];
        }>('/teacher/activities');
        if (epoch !== generation.current)
            return;
        setActivities(result.activities ?? []);
        const id = new URL(window.location.href).searchParams.get('activity');
        select(result.activities?.find(a => a.activityId === id));
        if (id && !result.activities?.some(a => a.activityId === id))
            setError('找不到這場活動，請從我的活動重新選擇');
        try {
            const saved = JSON.parse(sessionStorage.getItem('buzzer-create-' + t.id) ?? 'null');
            if (saved && typeof saved.name === 'string' && typeof saved.requestId === 'string')
                pending.current = saved;
        }
        catch { /* Invalid non-secret draft is ignored. */ }
    }
    useEffect(() => {
        const google = takeGoogleResult();
        if (google === 'ok')
            setNotice('Google 授權完成');
        else if (google === 'error')
            setError('Google 授權未完成，請重新授權');
    }, []);
    useEffect(() => {
        let alive = true;
        void get<{
            teacher: Teacher;
        }>('/teacher/session').then(async (result) => {
            if (alive)
                await load(result.teacher);
        }).catch(() => { }).finally(() => {
            if (alive)
                setReady(true);
        });
        return () => { alive = false; generation.current++; };
    }, []);
    async function run(action: () => Promise<void>) {
        if (running.current)
            return;
        running.current = true;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            await action();
        }
        catch (e) {
            setError(errorMessage(e));
        }
        finally {
            running.current = false;
            setBusy(false);
        }
    }
    function create(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const formData=new FormData(event.currentTarget);
        const name = String(formData.get('name') ?? '').trim();
        const rulesVersion=formData.get('classroom')==='on'?'classroom-v1' as const:undefined;
        if (!name || Array.from(name).length > 80 || /[\p{Cc}]/u.test(name)) {
            setError('請輸入 1 至 80 字的活動名稱');
            return;
        }
        void run(async () => {
            if (!pending.current || pending.current.name !== name || pending.current.rulesVersion!==rulesVersion)
                pending.current = { name, requestId: crypto.randomUUID(), ...(rulesVersion?{rulesVersion,rulesEdition:2 as const}:{}) };
            try {
                sessionStorage.setItem('buzzer-create-' + teacher!.id, JSON.stringify(pending.current));
            }
            catch { /* Server deduplication still applies during this page lifetime. */ }
            const result = await post<Activity>('/teacher/activities', pending.current);
            pending.current = undefined;
            sessionStorage.removeItem('buzzer-create-' + teacher!.id);
            setActivities(previous => [result, ...previous.filter(a => a.activityId !== result.activityId)]);
            select(result);
            setNotice('活動已建立，請匯入講義或新增題目');
        });
    }
    function importSheet(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const source = String(form.get('spreadsheetId')).trim();
        const spreadsheetId = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:[/?#]|$)/.exec(source)?.[1] ?? source;
        const sheetName = String(form.get('sheetName')).trim(), expectedCount = Number(form.get('expectedCount'));
        if (!spreadsheetId || !sheetName || !Number.isInteger(expectedCount) || expectedCount < 1 || expectedCount > 500) {
            setError('請輸入試算表、分頁名稱及 1 至 500 的預期題數');
            return;
        }
        void run(async () => {
            const result = await post<{
                questions: Question[];
            }>(`/teacher/activities/${activity!.activityId}/import`, { spreadsheetId, sheetName, expectedCount });
            setQuestions(result.questions);
            setNotice(`已匯入 ${result.questions.length} 題`);
        });
    }
    if (!ready)
        return <p role="status">確認登入狀態…</p>;
    if (!teacher)
        return <Auth onSignedIn={t => { void run(() => load(t)); }}/>;
    return <section>
  <div className="teacher-bar"><p>你好，<strong>{teacher.displayName}</strong></p><button className="secondary" disabled={busy} onClick={() => void run(async () => { await post('/teacher/logout', {});try{clearClassroomDrafts(sessionStorage)}catch{}; generation.current++; setTeacher(undefined); select(); setActivities([]); pending.current = undefined; setNotice(''); })}>登出</button></div>
  <h2>我的課堂活動</h2>
    {live.view?.mode==='legacy'&&<p className="muted">目前是歷史活動；請建立新活動以使用信心下注與優先作答。</p>}
  {activity ? <div className="activity-heading"><h3>{activity.name}</h3><p className="activity-code">活動代碼 <strong>{activity.activityCode}</strong></p><CodeCopy code={activity.activityCode}/>{live.view?.rulesVersion==='classroom-v1'&&<GroupPasswordReset key={activity.activityId} id={activity.activityId} groups={live.view.groups??[]}/>}{live.view?.rulesVersion==='classroom-v1'&&live.view.publicScoresEnabled&&<a target="_blank" rel="noopener noreferrer" href={`/teacher?leaderboard=${encodeURIComponent(activity.activityId)}`}>開啟獨立公用成績投影</a>}<p>{live.view?.phase === 'answer' ? '作答中' : live.view?.phase === 'results' ? '已結束' : '準備中'}</p><button className="secondary" disabled={busy} onClick={() => select()}>返回我的活動</button> {live.view?.viewerRole !== 'assistant' && <DeleteActivity key={activity.activityId} id={activity.activityId} name={activity.name} onDeleted={() => { setActivities(previous => previous.filter(a => a.activityId !== activity.activityId)); select(); setNotice('活動已刪除'); }}/>}</div> : <>
   <form onSubmit={create} noValidate><label>活動名稱<input name="name" defaultValue={pending.current?.name ?? ''}/><small>1 至 80 字，例如「自然課第一堂」</small></label><label className="check-label"><input type="checkbox" name="classroom"/>使用006新教室規則（第2版，與 OpenSpec 組一致）：題組計分、多選、組密碼、前五名與聊天</label><button disabled={busy}>建立活動</button></form>
   <ul className="activity-list">{activities.map(a => <li key={a.activityId}><button className="secondary" onClick={() => select(a)}>{a.name} · {a.activityCode}</button></li>)}</ul>
  </>}
  {activity && live.view?.viewerRole === 'assistant' ? <><p className="muted" role="note">助教模式：可查看各組作答並批改，不能開題、結束活動或修改設定。</p>{live.view.phase === 'results' ? <TeacherResults id={activity.activityId} results={live.view.results ?? []} view={live.view}/> : live.view.phase === 'answer' ? <Live view={live.view} id={activity.activityId}/> : <p role="status">活動尚未開始</p>}</> : activity && (live.view?.phase === 'results' ? <><TeacherResults id={activity.activityId} results={live.view.results ?? []} view={live.view}/>{live.view.rulesVersion==='classroom-v1'&&<QuestionEditor id={activity.activityId} view={live.view} referenceOnly/>}</> : live.view?.phase === 'answer' ? <><Countdown deadlineAt={live.view.deadlineAt} timeSync={live.timeSync}/><Live view={live.view} id={activity.activityId}/>{live.view.rulesEdition===2&&<QuestionEditor id={activity.activityId} view={live.view} referenceOnly/>}<EndActivity name={activity.name} busy={busy} onConfirm={() => void run(async () => { await post(`/teacher/activities/${activity.activityId}/end`, {}); })}/></> : <>
   {live.view?.rulesVersion==='classroom-v1'&&<><ActivityRules id={activity.activityId} view={live.view}/><QuestionEditor id={activity.activityId} view={live.view}/></>}
   <button className="secondary" disabled={busy} onClick={() => void run(async () => { if (await authorizeGoogle()) setNotice('Google 授權完成'); })}>授權 Google 試算表</button>
   <form onSubmit={importSheet} noValidate><label>試算表連結或 ID<input name="spreadsheetId"/></label><label>工作表分頁<input name="sheetName" defaultValue="學習單"/></label><label>預期可作答題數<input name="expectedCount" type="number" min={1} max={500} defaultValue={6}/></label><button disabled={busy}>匯入並核對格位</button></form>
   {live.view?.profile === 'extended' && <TimerSetting id={activity.activityId} durationSeconds={live.view.durationSeconds ?? null} revision={live.view.activityRevision ?? 0} perQuestion={live.view.rulesEdition===2}/>}
   {(questions.length > 0 || (live.view?.questions.length ?? 0) > 0) && <button disabled={busy} onClick={() => void run(async () => { await post(`/teacher/activities/${activity.activityId}/start`, {}); })}>開始活動</button>}
   {questions.length > 0 && <table><thead><tr><th>題號</th><th>答案格</th></tr></thead><tbody>{questions.map(q => <tr key={q.questionNo}><td>{q.questionNo}</td><td>{q.cell}</td></tr>)}</tbody></table>}
  </>)}
  {busy && <p role="status">處理中…</p>}{notice && <p role="status">{notice}</p>}{(error || live.error) && <p role="alert">{error || live.error}</p>}
 </section>;
}
