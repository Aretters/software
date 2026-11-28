import {TeacherWorkspace} from './TeacherWorkspace';
import {Clusters} from './Clusters';
import {parseRoute} from '../navigation/route';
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
import { errorMessage, post, get, ApiError } from '../api/request';
import { ConfirmDialog } from '../ConfirmDialog';
import { authorizeGoogle, takeGoogleResult, useGoogleStatus } from '../api/google';
import { Countdown } from '../Countdown';
import { TimerSetting } from './TimerSetting';
type Activity = {
    activityId: string;
    activityCode: string;
    name: string;
    phase: 'prepare' | 'answer' | 'results';
    courseId?: string | null;
};
type Question = {
    questionNo: string;
    cell: string;
    content?: string|null;
    status?: string;
};
type ImportSource = { mode?:'question-text'; previewToken?:string; spreadsheetId: string; sheetName: string; expectedCount: number };
export function Prepare() {
    const [source,setSource]=useState<'manual'|'sheet'>(()=>parseRoute(window.location.pathname+window.location.search).source);
    const [teacher, setTeacher] = useState<Teacher>(), [ready, setReady] = useState(false), [activity, setActivity] = useState<Activity>(), [activities, setActivities] = useState<Activity[]>([]);
    const [preview, setPreview] = useState<{ count: number; units: number; existingQuestions?: number; previewToken?: string; questions: Question[] }>();
    const [replaceImport, setReplaceImport] = useState<ImportSource & { message: string }>();
    const google = useGoogleStatus(Boolean(teacher));
    const [questions, setQuestions] = useState<Question[]>([]), [notice, setNotice] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const running = useRef(false), generation = useRef(0), pending = useRef<{
        name: string;
        rulesVersion?:'classroom-v1';
        rulesEdition?:1|2;
        profile?:'base'|'extended';
        durationSeconds?:number|null;
        requestId: string;
    } | undefined>(undefined);
    const [restartRequired,setRestartRequired]=useState(false);
    const live = useActivityView('teacher', teacher ? activity?.activityId : undefined);
    useEffect(() => { if (live.unauthorized) {
        generation.current++;
        setTeacher(undefined);
        setActivity(undefined);
        setActivities([]);
        setQuestions([]);
    } }, [live.unauthorized]);
    function select(next?: Activity,fromOperation=false) {
        const url=new URL(window.location.href);
        if(next)url.searchParams.set('activity',next.activityId);else url.searchParams.delete('activity');
        if(next?.activityId!==activity?.activityId){
            if(!fromOperation&&running.current){setError('正在處理原活動，請等待完成後再切換活動。');const current=new URL(window.location.href);if(activity)current.searchParams.set('activity',activity.activityId);else current.searchParams.delete('activity');history.replaceState(null,'',current);window.dispatchEvent(new Event('workspace-location'));return}
            if(!fromOperation&&!window.dispatchEvent(new CustomEvent('workspace-before-navigation',{detail:url.pathname+url.search,cancelable:true})))return;
            url.searchParams.delete('work');
        }
        setActivity(next);setQuestions([]);setPreview(undefined);setError('');
        history.replaceState(null,'',url);window.dispatchEvent(new Event('workspace-location'));
    }
    // A course activity is entered from 我的課程, so leaving it (or deleting it) goes back to that course page.
    function backToCourse(courseId:string){
        const target=`/teacher?courses=1&screen=course&courseId=${encodeURIComponent(courseId)}`;
        if(running.current){setError('正在處理原活動，請等待完成後再離開。');return}
        if(!window.dispatchEvent(new CustomEvent('workspace-before-navigation',{detail:target,cancelable:true})))return;
        history.pushState(null,'',target);window.dispatchEvent(new Event('workspace-location'));
    }
    useEffect(()=>{const pop=()=>{const id=new URL(window.location.href).searchParams.get('activity');if(id!==activity?.activityId&&(id||activity)){const next=activities.find(a=>a.activityId===id);select(next);if(id&&!next)setError('找不到這場活動，請從我的活動重新選擇')}};window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[activities,activity?.activityId]);
    async function load(t: Teacher) {
        const epoch = ++generation.current;
        pending.current = undefined;
        setRestartRequired(false);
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
        select(result.activities?.find(a => a.activityId === id),true);
        if (id && !result.activities?.some(a => a.activityId === id))
            setError('找不到這場活動，請從我的活動重新選擇');
        try {
            const saved = JSON.parse(sessionStorage.getItem('buzzer-create-' + t.id) ?? 'null');
            if (saved && typeof saved.name === 'string' && typeof saved.requestId === 'string' && Object.keys(saved).every(k=>['name','requestId','rulesVersion','rulesEdition','profile','durationSeconds'].includes(k)))
                pending.current = saved;
        }
        catch { setError('無法讀取建立草稿，請重新輸入活動名稱'); }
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
        const rulesVersion='classroom-v1' as const;
        if (!name || Array.from(name).length > 80 || /[\p{Cc}]/u.test(name)) {
            setError('請輸入 1 至 80 字的活動名稱');
            return;
        }
        void run(async () => {
            if (restartRequired) return;
            if (!pending.current || pending.current.name !== name)
                pending.current = { name, requestId: crypto.randomUUID(), rulesVersion, rulesEdition:2 };
            try {
                sessionStorage.setItem('buzzer-create-' + teacher!.id, JSON.stringify(pending.current));
            }
            catch { setNotice('瀏覽器無法保存草稿，請保持此頁開啟再重試'); }
            let result:Activity;
            try { result=await post<Activity>('/teacher/activities',pending.current); }
            catch(e){ if(e && typeof e==='object' && 'code' in e && ['NEW_ACTIVITY_RULES_REQUIRED','NOT_FOUND','CREATE_INTENT_UNVERIFIABLE'].includes(String(e.code)))setRestartRequired(true); throw e; }
            pending.current = undefined;
            try {sessionStorage.removeItem('buzzer-create-' + teacher!.id);}catch{}
            setActivities(previous => [result, ...previous.filter(a => a.activityId !== result.activityId)]);
            select(result,true);
            setNotice('活動已建立，請匯入講義或新增題目');
        });
    }
    // OpenSpec parity: preview the numbers, count and answer cells before importing; nothing is saved.
    function previewSheet(form: HTMLFormElement) {
        const data = new FormData(form);
        const source = String(data.get('spreadsheetId')).trim();
        const spreadsheetId = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:[/?#]|$)/.exec(source)?.[1] ?? source;
        const sheetName = String(data.get('sheetName')).trim();
        if (!spreadsheetId || !sheetName) { setError('請輸入試算表連結或 ID 與分頁名稱'); return; }
        void run(async () => {
            const result = await post<{ count: number; units: number; existingQuestions?: number; previewToken?: string; questions: Question[] }>(`/teacher/activities/${activity!.activityId}/import`, { spreadsheetId, sheetName, preview: true, ...(live.view?.rulesEdition===2?{mode:'question-text'}:{}) });
            setPreview(result);
            const count = form.elements.namedItem('expectedCount');
            if (count instanceof HTMLInputElement) count.value = String(result.count);
        });
    }
    function importSheet(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const source = String(form.get('spreadsheetId')).trim();
        const spreadsheetId = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:[/?#]|$)/.exec(source)?.[1] ?? source;
        const sheetName = String(form.get('sheetName')).trim(), expectedCount = Number(form.get('expectedCount'));
        if (!spreadsheetId || !sheetName || !Number.isInteger(expectedCount) || expectedCount < 1 || expectedCount > 100) {
            setError('請輸入試算表、分頁名稱及 1 至 100 的預期題數');
            return;
        }
        const withText=live.view?.rulesEdition===2;
        if(withText&&!preview?.previewToken){setError('請先預覽題文與答案格');return;}
        submitImport({ spreadsheetId, sheetName, expectedCount, ...(withText?{mode:'question-text',previewToken:preview?.previewToken}:{}) });
    }
    // An activity that already has saved questions is replaced only after the teacher confirms it.
    function submitImport(source: ImportSource, replace = false) {
        void run(async () => {
            try {
                const result = await post<{
                    questions: Question[];
                }>(`/teacher/activities/${activity!.activityId}/import`, { ...source, ...(replace ? { replace: true } : {}) });
                setReplaceImport(undefined);
                setQuestions(result.questions);
                setPreview(undefined);
                setNotice(`已匯入 ${result.questions.length} 題`);
            } catch (e) {
                if (!replace && e instanceof ApiError && e.code === 'QUESTIONS_EXIST') { setReplaceImport({ ...source, message: e.message }); return; }
                if(e instanceof ApiError&&['PREVIEW_REQUIRED','PREVIEW_CHANGED','IMPORT_CHANGED'].includes(e.code??'')){setPreview(undefined);setReplaceImport(undefined);}
                throw e;
            }
        });
    }
    if (!ready)
        return <p role="status">確認登入狀態…</p>;
    if (!teacher)
        return <Auth onSignedIn={t => { void run(() => load(t)); }}/>;
    return <section>
  {/* Signing out belongs to 我的帳號 (登出 Google also ends the teacher sign-in); only the standalone activity list keeps it. */}
  {!activity&&<div className="teacher-bar"><p>你好，<strong>{teacher.displayName}</strong></p><button className="secondary" disabled={busy} onClick={() => void run(async () => { await post('/teacher/logout', {});try{clearClassroomDrafts(sessionStorage)}catch{}; generation.current++; setTeacher(undefined); select(); setActivities([]); pending.current = undefined; setNotice(''); })}>登出</button></div>}
  <h2>我的課堂活動</h2>
    {live.view?.mode==='legacy'&&<p className="muted">目前是歷史活動；請建立新活動以使用信心下注與優先作答。</p>}
  {activity ? <div className="activity-heading"><h3>{activity.name}</h3><p className="activity-code">活動代碼 <strong>{activity.activityCode}</strong></p><CodeCopy code={activity.activityCode}/>{live.view?.rulesVersion==='classroom-v1'&&live.view.viewerRole!=='assistant'&&<GroupPasswordReset key={activity.activityId} id={activity.activityId} groups={live.view.groups??[]}/>}{live.view?.rulesVersion==='classroom-v1'&&live.view.publicScoresEnabled&&<a target="_blank" rel="noopener noreferrer" href={`/teacher?leaderboard=${encodeURIComponent(activity.activityId)}`}>開啟獨立公用成績投影</a>}<p>{live.view?.phase === 'answer' ? '作答中' : live.view?.phase === 'results' ? '已結束' : '準備中'}</p>{/* 返回課程, 開始活動／結束活動 and 刪除活動 share one row, visible on every tab. */}{(() => { const starting = live.view?.phase === 'prepare' && live.view.viewerRole !== 'assistant', ready = questions.length > 0 || (live.view?.questions.length ?? 0) > 0; return <><div className="activity-actions"><button className="secondary" disabled={busy} onClick={() => activity.courseId ? backToCourse(activity.courseId) : select()}>{activity.courseId ? '返回課程' : '返回我的活動'}</button>{live.view?.phase === 'answer' && live.view.viewerRole !== 'assistant' && <EndActivity name={activity.name} busy={busy} onConfirm={() => void run(async () => { await post(`/teacher/activities/${activity.activityId}/end`, {}); })}/>}{starting && <button className="start-activity-action" disabled={busy || !ready} aria-describedby={ready ? undefined : 'start-activity-hint'} onClick={() => void run(async () => { await post(`/teacher/activities/${activity.activityId}/start`, {}); })}>開始活動</button>}{live.view?.viewerRole !== 'assistant' && <DeleteActivity key={activity.activityId} id={activity.activityId} name={activity.name} onDeleted={() => { setActivities(previous => previous.filter(a => a.activityId !== activity.activityId)); if (activity.courseId) { backToCourse(activity.courseId); return; } select(); setNotice('活動已刪除'); }}/>}</div>{starting && !ready && <small id="start-activity-hint" className="start-activity-hint">請先到「題目與計分」建立或匯入題目</small>}</>; })()}</div> : <>
   <fieldset className="source-choice"><legend>建立方式</legend><label><input type="radio" name="createSource" checked={source==='manual'} onChange={()=>setSource('manual')}/>手動建立題目</label><label><input type="radio" name="createSource" checked={source==='sheet'} onChange={()=>setSource('sheet')}/>匯入 Google 學習單</label><p>先建立活動，再前往設定及題目。切換建立方式不會送出資料。</p></fieldset>
   <form onSubmit={create} noValidate><label>活動名稱<input name="name" defaultValue={pending.current?.name ?? ''}/><small>1 至 80 字，例如「自然課第一堂」</small></label><p>新活動使用新教室規則第2版：題組計分、多選、組密碼、前五名與聊天</p><button disabled={busy||restartRequired}>{pending.current?'重試原建立操作':'建立活動'}</button>{restartRequired&&<button type="button" disabled={busy} onClick={()=>{pending.current=undefined;setRestartRequired(false);try{sessionStorage.removeItem('buzzer-create-'+teacher!.id)}catch{};setNotice('已開始新的第2版建立操作，請確認名稱後送出');}}>開始新的第2版操作</button>}</form>
   <ul className="activity-list">{activities.map(a => <li key={a.activityId}><button className="secondary" onClick={() => select(a)}>{a.name} · {a.activityCode}</button></li>)}</ul>
  </>}
  {activity&&live.view?<TeacherWorkspace key={'workspace:'+activity.activityId} id={activity.activityId} phase={live.view.phase} assistant={live.view.viewerRole==='assistant'}
    settings={<>
      {live.view.rulesVersion==='classroom-v1'&&<ActivityRules id={activity.activityId} view={live.view}/>}
      {live.view.profile==='extended'&&<TimerSetting id={activity.activityId} durationSeconds={live.view.durationSeconds??null} revision={live.view.activityRevision??0} perQuestion={live.view.rulesEdition===2}/>}
      <p className="muted">設定完成後，前往「題目與計分」建立或匯入題目；準備好後按上方的「開始活動」。</p>
    </>}
    questions={<>
      <fieldset className="source-choice"><legend>題目來源</legend><label><input type="radio" name="questionSource" checked={source==='manual'} onChange={()=>setSource('manual')}/>手動建題</label><label><input type="radio" name="questionSource" checked={source==='sheet'} onChange={()=>setSource('sheet')}/>Google 學習單</label></fieldset>
      {live.view.rulesVersion==='classroom-v1'&&<div hidden={source!=='manual'} inert={source!=='manual'}><QuestionEditor id={activity.activityId} view={live.view}/></div>}
      <div hidden={source!=='sheet'} inert={source!=='sheet'}>
   {google?.serviceAccount ? <p className="muted" role="note">學習單由伺服器服務帳戶讀寫，不需授權 Google。請將副本設為「知道連結的任何人：編輯者」；課程活動也可只分享給 <strong>{google.email}</strong>，並新增「課程設定」分頁、在 A1 填入課程代碼。</p> : <button className="secondary" disabled={busy} onClick={() => void run(async () => { if (await authorizeGoogle()) setNotice('Google 授權完成'); })}>授權 Google 試算表</button>}
   <form onSubmit={importSheet} onChange={()=>{setPreview(undefined);setReplaceImport(undefined)}} noValidate><label>試算表連結或 ID<input name="spreadsheetId"/></label><label>工作表分頁<input name="sheetName" defaultValue="學習單"/></label><label>預期可作答題數<input name="expectedCount" type="number" min={1} max={100} defaultValue={6}/></label><button type="button" className="secondary" disabled={busy} onClick={e => previewSheet(e.currentTarget.form!)}>預覽題目與答案格</button> <button disabled={busy}>匯入並核對格位</button></form>
   {replaceImport && <ConfirmDialog title="以學習單取代現有題目？" message={`${replaceImport.message}。取代後無法復原。`} confirmText="取代並匯入" busy={busy} error={error} onCancel={() => setReplaceImport(undefined)} onConfirm={() => { const { message: _message, ...source } = replaceImport; submitImport(source, true); }}/>}
   {preview && <div className="teaching-card" role="status"><p>預覽：{preview.count} 題（{preview.units} 個搶答單位）。確認無誤後按「匯入並核對格位」。</p>{(preview.existingQuestions ?? 0) > 0 && <p role="alert">這場活動已有 {preview.existingQuestions} 題題目；匯入會以學習單取代全部題目、題文與參考答案。</p>}<table><thead><tr><th>題號</th><th>答案格</th>{preview.previewToken&&<th>題目內容</th>}</tr></thead><tbody>{preview.questions.map(q => <tr key={q.questionNo}><td>{q.questionNo}</td><td>{q.cell}</td>{preview.previewToken&&<td style={{whiteSpace:'pre-wrap'}}>{q.content??({ 'no-header':'未找到題文欄', blank:'題文空白', ambiguous:'題文歸屬不明', unsupported:'公式或非文字不支援', 'too-long':'題文超過上限' } as Record<string,string>)[q.status??'']??'未匯入題文'}</td>}</tr>)}</tbody></table></div>}
      {questions.length>0&&<div role="region" aria-label="已匯入答案格" className="table-scroll"><table><thead><tr><th>題號</th><th>答案格</th></tr></thead><tbody>{questions.map(q=><tr key={q.questionNo}><td>{q.questionNo}</td><td>{q.cell}</td></tr>)}</tbody></table></div>}
      </div>
    </>}
    monitor={live.view.phase==='prepare'?<><h3>已加入小組</h3>{live.view.groups?.length?<ul>{live.view.groups.map(g=><li key={g.id}>{g.name}</li>)}</ul>:<p role="status">等待學生加入</p>}</>:<>
      {live.view.viewerRole==='assistant'&&<p role="note">助教模式：只能執行已授權批改，不能管理活動或寫回。</p>}
      <Countdown deadlineAt={live.view.deadlineAt} timeSync={live.timeSync}/><Live view={live.view} id={activity.activityId} includeTools={false}/>
    </>}
    results={<TeacherResults id={activity.activityId} results={live.view.results??[]} view={live.view} serviceAccount={google?.serviceAccount} panel="summary"/>}
    tools={<>{/* 參考答案 lives in 更多工具 (owner only: assistants have no tools tab). */}{(live.view.rulesEdition===2||live.view.phase==='results'&&live.view.rulesVersion==='classroom-v1')&&<QuestionEditor id={activity.activityId} view={live.view} referenceOnly/>}{live.view.phase==='results'?<TeacherResults id={activity.activityId} results={live.view.results??[]} view={live.view} serviceAccount={google?.serviceAccount} panel="tools"/>:<Clusters id={activity.activityId} view={live.view}/>}</>}
  />:activity?<p role="status">正在載入活動工作區…</p>:null}
  {busy && <p role="status">處理中…</p>}{notice && <p role="status">{notice}</p>}{(error || live.error) && <p role="alert">{error || live.error}</p>}
 </section>;
}
