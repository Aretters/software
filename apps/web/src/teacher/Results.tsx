import {DisplayStatus} from './DisplayStatus';
import {ProgressFilter} from './ProgressFilter';
import { ExtendedResults } from '../results/ExtendedResults';
import { CsvDownload } from './CsvDownload';
import { Clusters } from './Clusters';
import { ScoringControls } from './ScoringControls';
import type { View } from '../api/useActivityView';
import { useState } from 'react';
import { errorMessage, post } from '../api/request';
import { authorizeGoogle } from '../api/google';
import type { Result } from '../api/useActivityView';
import { Results } from '../student/Results';
export function TeacherResults({ id, results, view, serviceAccount, panel='all' }: {
    id: string;
    results: Result[];
    view?: View;
    serviceAccount?: boolean;
    panel?:'all'|'summary'|'tools';
}) {
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    async function recover(){if(busy||!view?.exportOperationId)return;setBusy(true);setError('');try{const result=await post<{status:string;message:string}>(`/teacher/activities/${id}/export-recovery`,{operationId:view.exportOperationId,requestId:crypto.randomUUID()});setNotice(result.message)}catch(e){setError(errorMessage(e))}finally{setBusy(false)}}
    async function authorize() {
        if (busy)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            if (await authorizeGoogle())
                setNotice('Google 授權完成');
        }
        catch (failure) {
            setError(errorMessage(failure));
        }
        finally {
            setBusy(false);
        }
    }
    async function write() {
        if (busy)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const { status } = await post<{
                status: string;
            }>(`/teacher/activities/${id}/export`, view?.profile==='extended'?{expectedResultRevision:view.resultRevision??0,requestId:crypto.randomUUID()}:{});
            setNotice(status === 'success' ? '已核對寫回結果' : '寫回結果待查核，請先確認原工作表');
        }
        catch (failure) {
            setError(errorMessage(failure));
        }
        finally {
            setBusy(false);
        }
    }
    return <>
    {panel!=='tools'&&<><Results results={results} resolvedResults={view?.resolvedResults}/>
    {view?.resolvedResults?.map(q=><p key={q.questionNo}>第 {q.questionNo} 題：{view.rulesVersion==='classroom-v1'?'最快送出':'原首收'} {q.originalFirst??'無'}；正式勝者 {q.state==='pending'?'待確認':q.winner??'無已確認正確答案'}</p>)}
    </>}
    {panel==='all'&&view && <><ScoringControls id={id} view={view}/>{view.rulesVersion==='classroom-v1'&&<><ProgressFilter id={id} view={view}/><DisplayStatus id={id}/></>}</>}
    {panel!=='summary'&&view?.viewerRole!=='assistant'&&<>
    {view?.rulesEdition===2&&view.syncAfterClose?<p className="muted" role="note">學習單在每題關閉、改判後自動寫回，請在同步狀態查看結果。</p>:<><p>寫回前，請先停止原表的共同編輯。</p>
    <button disabled={busy||Boolean(view?.exportStatus)} onClick={() => { void write(); }}>寫回原工作表</button></>}
    {!serviceAccount&&<button className="secondary" disabled={busy} onClick={() => { void authorize(); }}>重新授權 Google 試算表</button>}
    <CsvDownload id={id}/>
    {Boolean(view?.exportStatus)&&<><p role="status">{view?.exportStatus==='pending'?'寫回進行中，請勿重複送出。':'寫回結果不明，不能再次寫入，請先查核。'}</p><button disabled={busy||view?.exportStatus!=='unknown'} onClick={()=>void recover()}>只讀查核寫回狀態</button></>}
    {view&&<ExtendedResults id={id} role="teacher" view={view}/>}
    {view && <Clusters id={id} view={view}/>}
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}
