export type ActivityScore={activityId:string;participated:boolean;publication:'not-participated'|'unpublished'|'published';wagerScore:number|null;speedScore:number|null;totalScore:number|null;provisional:boolean}
export type CourseSummary={membershipId:string;groupId:string;publishedTotalScore:number;provisional:boolean;activities:ActivityScore[]}
export function StudentCourseSummary({summary}:{summary:CourseSummary}){return <div role="status"><p>課程已公布總分：{summary.publishedTotalScore}{summary.provisional?'（暫定）':''}</p>{!summary.activities.length&&<p>尚無活動</p>}</div>}
export function ActivityScoreLabel({score}:{score:ActivityScore}){
 return <span>{!score.participated?'未參加 · —':score.publication==='unpublished'?'已參加 · 待公布':`已參加 · 已公布得分：${score.totalScore}${score.provisional?'（暫定）':''}`}</span>
}
