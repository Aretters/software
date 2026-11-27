import { classroomRules, edition2 } from './rules.ts';
import { unitStatus } from './score-components.ts';
import type Database from 'better-sqlite3';
export type ResultSubmission = {groupId:string;groupName:string;answerText:string;receivedAt:number;receiptSeq:number;wager:number|null;status:string;judgmentRevision:number;score:number;wagerScore?:number;speedScore?:number;pendingSpeedReason?:string|null;scoreRevision?:number};
export type ResolvedQuestion = {referenceAnswer?:string|null;questionNo:string;unitId:string|null;openedAt:number|null;unitRevision:number;submissionRevision:number;state:'pending'|'correct'|'none';originalFirst:ResultSubmission|null;winner:ResultSubmission|null;submissions:ResultSubmission[]};
export type ResultsSnapshot = {rulesVersion?:string;activityId:string;phase:string;profile:string;mode:string;activityRevision:number;resultRevision:number;questions:ResolvedQuestion[];groups:{id:string;name:string;totalScore:number;wagerScore?:number;speedScore?:number}[]};
export function resultsSnapshot(db:Database.Database,id:string,teacherId:string):ResultsSnapshot|undefined {
 if(!/^[\w-]{1,64}$/.test(id)||!/^[\w-]{1,64}$/.test(teacherId))throw new Error('DOMAIN:INVALID_ID');
 return db.transaction(()=>{
 const a=db.prepare('SELECT phase,bonus_profile AS profile,mode,revision AS activityRevision,result_revision AS resultRevision FROM activity WHERE id=? AND owner_teacher_id=?').get(id,teacherId) as Omit<ResultsSnapshot,'activityId'|'questions'|'groups'>|undefined;
 if(!a)return undefined;
 const classroom=Boolean(classroomRules(db,id));
 const questions=db.prepare(`SELECT q.question_no AS questionNo,r.unit_id AS unitId,r.opened_at AS openedAt,COALESCE(u.revision,r.revision,0) AS unitRevision,v.submission_revision AS submissionRevision FROM question q LEFT JOIN question_definition d ON d.activity_id=q.activity_id AND d.question_no=q.question_no LEFT JOIN question_round r ON r.activity_id=q.activity_id AND r.question_no=q.question_no LEFT JOIN question_unit u ON u.activity_id=r.activity_id AND u.id=r.unit_id JOIN question_submission_version v ON v.activity_id=q.activity_id AND v.question_no=q.question_no WHERE q.activity_id=? ORDER BY ${classroom?'COALESCE(d.ordinal,(SELECT COUNT(*) FROM question x WHERE x.activity_id=q.activity_id AND x.target_row IS NOT NULL AND (x.target_row<q.target_row OR (x.target_row=q.target_row AND x.target_col<q.target_col)))),q.question_no':'q.target_row,q.target_col'}`).all(id) as Omit<ResolvedQuestion,'submissions'|'winner'|'originalFirst'|'state'>[];
 const groups=db.prepare('SELECT g.id,g.display_name AS name,COALESCE(s.total_score,0) AS totalScore FROM activity_group g LEFT JOIN group_score s ON s.activity_id=g.activity_id AND s.group_id=g.id WHERE g.activity_id=? ORDER BY g.display_name,g.id').all(id) as ResultsSnapshot['groups'];
 if(classroom)for(const g of groups){const score=db.prepare('SELECT COALESCE(SUM(wager_score),0) AS wagerScore,COALESCE(SUM(speed_score),0) AS speedScore FROM score_component_state WHERE activity_id=? AND group_id=?').get(id,g.id) as {wagerScore:number;speedScore:number};Object.assign(g,score,{totalScore:score.wagerScore+score.speedScore})}
 const resolved:ResolvedQuestion[]=questions.map(q=>{
 const submissions=db.prepare(`SELECT s.group_id AS groupId,g.display_name AS groupName,s.answer_text AS answerText,s.received_at AS receivedAt,s.receipt_seq AS receiptSeq,s.wager,COALESCE(j.status,'pending') AS status,COALESCE(j.revision,0) AS judgmentRevision,COALESCE((SELECT SUM(delta) FROM score_entry e WHERE e.activity_id=s.activity_id AND e.question_no=s.question_no AND e.group_id=s.group_id),0) AS score FROM submission s JOIN activity_group g ON g.activity_id=s.activity_id AND g.id=s.group_id LEFT JOIN judgment j ON j.activity_id=s.activity_id AND j.question_no=s.question_no AND j.group_id=s.group_id WHERE s.activity_id=? AND s.question_no=? ORDER BY s.receipt_seq`).all(id,q.questionNo) as ResultSubmission[];
 if(classroom)Object.assign(q,{referenceAnswer:(db.prepare('SELECT reference_answer FROM question_definition WHERE activity_id=? AND question_no=?').get(id,q.questionNo) as {reference_answer:string|null}|undefined)?.reference_answer??null});
 if(classroom)for(const item of submissions){const score=db.prepare('SELECT wager_score AS wagerScore,speed_score AS speedScore,provisional_reason AS pendingSpeedReason,score_revision AS scoreRevision FROM score_component_state WHERE activity_id=? AND group_id=? AND question_no=?').get(id,item.groupId,q.questionNo) as {wagerScore:number;speedScore:number;pendingSpeedReason:string|null;scoreRevision:number}|undefined;Object.assign(item,score??{wagerScore:0,speedScore:0,pendingSpeedReason:'unjudged',scoreRevision:0});item.score=(item.wagerScore??0)+(item.speedScore??0)}
 const first=submissions[0]??null;
 if(a.profile==='extended'){
 let winner:ResultSubmission|null=null,state:ResolvedQuestion['state']='none';
 for(const s of submissions){if(s.status==='pending'){state='pending';break}if(s.status==='correct'){winner=s;state='correct';break}}
 return {...q,submissions,originalFirst:first,winner,state};
 }
 return {...q,submissions,originalFirst:first,winner:first,state:first?'correct' as const:'none' as const};
 });
 if(edition2(classroomRules(db,id)))unitWinners(resolved);
 return {...a,...(classroom?{rulesVersion:'classroom-v1'}:{}),activityId:id,groups,questions:resolved};
 })();
}

/** Edition 2 (007): the unit winner is the earliest complete submission not judged incorrect; it owns every member question. */
function unitWinners(questions:ResolvedQuestion[]){
 const units=new Map<string,ResolvedQuestion[]>();
 for(const q of questions)if(q.unitId)units.set(q.unitId,[...(units.get(q.unitId)??[]),q]);
 for(const members of units.values()){
  const groups=new Map<string,{seq:number;statuses:string[]}>();
  for(const q of members)for(const s of q.submissions){const g=groups.get(s.groupId)??{seq:s.receiptSeq,statuses:[]};g.seq=Math.min(g.seq,s.receiptSeq);g.statuses.push(s.status);groups.set(s.groupId,g)}
  let winner:string|null=null,state:ResolvedQuestion['state']='none';
  for(const [groupId,g] of [...groups.entries()].sort((x,y)=>x[1].seq-y[1].seq)){const status=g.statuses.length===members.length?unitStatus(g.statuses):'pending';if(status==='incorrect')continue;state=status==='correct'?'correct':'pending';winner=status==='correct'?groupId:null;break}
  for(const q of members){q.state=state;q.winner=winner?q.submissions.find(s=>s.groupId===winner)??null:null}
 }
}
