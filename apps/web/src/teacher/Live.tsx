import {DisplayStatus} from './DisplayStatus';
import {TopFive} from '../student/TopFive';
import {ProgressFilter} from './ProgressFilter';
import { ScoringControls } from './ScoringControls';
import { Clusters } from './Clusters';
import type { View } from '../api/useActivityView';
export function Live({ view, id, includeTools=true }: {
    view: View;
    id?: string;
    includeTools?:boolean;
}) {
    if(view.rulesVersion==='classroom-v1'&&id)return <>{view.phase==='answer'&&view.rulesEdition===2&&<TopFive id={id} role="teacher" publicVersion={view.publicVersion}/>}<ScoringControls id={id} view={view}/><ProgressFilter id={id} view={view}/><DisplayStatus id={id} readOnly={view.viewerRole==='assistant'}/>{includeTools&&view.viewerRole!=='assistant'&&<Clusters id={id} view={view}/>}</>;
    return <>
    {id && <ScoringControls id={id} view={view}/>}
    <h2>作答進度</h2>
    <table>
      <thead><tr><th>組別</th><th>題號</th><th>答案</th><th>收件時間</th></tr></thead>
      <tbody>{view.groups?.flatMap((group) => view.questions.map((question) => {
            const answer = group.submissions.find((submission) => submission.questionNo === question);
            return <tr key={group.id + question}>
          <td>{group.name}</td><td>{question}</td><td>{answer?.answerText ?? '未送出'}</td>
          <td>{answer?.receivedAt === undefined ? '—' : new Date(answer.receivedAt).toLocaleTimeString()}</td>
        </tr>;
        }))}</tbody>
    </table>
    {id&&includeTools&&view.viewerRole!=='assistant'&&<Clusters id={id} view={view}/>}
  </>;
}
