import {ClusterPool} from '../analysis/cluster-pool.ts';
import {clusterAnswers,type ClusterAnswer} from '../analysis/clusters.ts';
import {getSession} from '../auth/session.ts';
import {ranking,groupReport,reportCsv,replay} from '../exports/report.ts';
import type {FastifyInstance} from 'fastify';
import type {ClassroomDatabase} from '../db/writer.ts';
import type {ResultsSnapshot} from '../activity/results-resolver.ts';
import {ownedActivity} from '../auth/activity-owner.ts';
import {resultsCsv} from '../exports/csv.ts';
import {fail} from './prepare-routes.ts';
export function registerBonusRoutes(apps:{teacher:FastifyInstance;student:FastifyInstance},db:ClassroomDatabase){
 let inFlight=0;
 const pool=new ClusterPool();apps.teacher.addHook('onClose',async()=>{await pool.close()});
 apps.teacher.get<{Params:{id:string}}>('/teacher/activities/:id/results.csv',async(req,reply)=>{
  if(Object.keys(req.query as object).length)return fail(req,reply,400,'INVALID_QUERY','下載不接受額外查詢欄位');
  const owner=await ownedActivity(db,req,req.params.id,true);
  if(owner.status!==200)return fail(req,reply,owner.status,'ACTIVITY_ACCESS',owner.status===401?'請先登入老師帳號':'找不到這場活動');
  if(inFlight>=2)return fail(req,reply,503,'EXPORT_BUSY','匯出正在處理，請稍後重試');
  inFlight++;
  try{
   const snapshot=await db.operation<ResultsSnapshot|undefined>('results-snapshot',{id:req.params.id,teacherId:owner.session.teacher_id});
   if(!snapshot)return fail(req,reply,404,'NOT_FOUND','找不到這場活動');
   if(snapshot.phase!=='results')return fail(req,reply,409,'WRONG_PHASE','請先結束活動再下載結果');
   return reply.header('Cache-Control','private, no-store').header('Content-Disposition','attachment; filename="classroom-results.csv"').header('X-Content-Type-Options','nosniff').header('X-Result-Revision',String(snapshot.resultRevision)).type('text/csv; charset=utf-8').send(resultsCsv(snapshot));
  }finally{inFlight--}
 });
 for(const role of ['teacher','student'] as const)for(const action of ['ranking','report','report.csv','replay'] as const){
 const routes=role==='teacher'&&action.startsWith('report')?[`/teacher/activities/:id/groups/:groupId/${action}`]:[`/${role}/activities/:id/${action}`];
 for(const path of routes)apps[role].get<{Params:{id:string;groupId?:string};Querystring:{questionNo?:string}}>(path,async(req,reply)=>{
  const allowed=action==='replay'?['questionNo']:[];if(Object.keys(req.query).some(k=>!allowed.includes(k)))return fail(req,reply,400,'INVALID_QUERY','查詢包含不支援欄位');
  const session=await getSession(db,req,role);if(!session)return fail(req,reply,401,'SESSION_REQUIRED','請重新登入或加入活動');
  if(!/^[\w-]{1,64}$/.test(req.params.id))return fail(req,reply,400,'INVALID_ID','活動識別格式不正確');
  if(role==='student'&&session.activity_id!==req.params.id)return fail(req,reply,403,'WRONG_ACTIVITY','無法查看其他活動');
  const [a]=await db.execute<[{owner:string;profile:string;publicVersion:number|null;publicEnabled:number|null}|undefined]>([{sql:'SELECT owner_teacher_id AS owner,bonus_profile AS profile,(SELECT public_version FROM activity_rules WHERE activity_id=activity.id) AS publicVersion,(SELECT public_scores_enabled FROM activity_rules WHERE activity_id=activity.id) AS publicEnabled FROM activity WHERE id=?',params:[req.params.id],mode:'get'}]);
  if(!a||(role==='teacher'&&a.owner!==session.teacher_id))return fail(req,reply,404,'NOT_FOUND','找不到這場活動');
  if(role==='student'&&a.profile!=='extended')return fail(req,reply,409,'LEGACY_MODE','歷史活動沿用本組結果');
  const s=await db.operation<ResultsSnapshot>('results-snapshot',{id:req.params.id,teacherId:a.owner});
  if(s.phase!=='results')return fail(req,reply,409,'WRONG_PHASE','活動結束後才能查看');
  reply.header('X-Content-Type-Options','nosniff').header('Cache-Control','private, no-store').header(role==='student'&&s.rulesVersion?'X-Public-Version':'X-Result-Revision',String(role==='student'&&s.rulesVersion?a.publicVersion??0:s.resultRevision));
  try{
   if(action==='ranking'){if(role==='student'&&s.rulesVersion){if(!a.publicEnabled)return fail(req,reply,409,'PUBLIC_SCORES_DISABLED','本活動未啟用公用成績');return db.operation('classroom-query',{id:req.params.id,kind:'leaderboard',query:{},session})}return ranking(s);}
   if(action==='replay'){if(typeof req.query.questionNo!=='string'||!/^[1-9]\d*(?:（[1-9]\d*）)?$/.test(req.query.questionNo))return fail(req,reply,400,'INVALID_QUESTION','請選擇有效題號');const value=replay(s,req.query.questionNo);if(role==='student'&&s.rulesVersion){const {resultRevision,...body}=value;return {...body,events:a.publicEnabled?body.events:body.events.map(({wagerScore,speedScore,totalScore,pendingSpeedReason,...event})=>event),publicVersion:a.publicVersion??0}}return value}
   const report=groupReport(s,role==='student'?session.group_id!:req.params.groupId!);
   if(role==='student'&&s.rulesVersion){if(action==='report.csv')return reply.header('Content-Disposition','attachment; filename="group-report.csv"').type('text/csv; charset=utf-8').send(reportCsv(report,a.publicVersion??0));const {resultRevision,...body}=report;return {...body,publicVersion:a.publicVersion??0}}
   return action==='report.csv'?reply.header('Content-Disposition','attachment; filename="group-report.csv"').type('text/csv; charset=utf-8').send(reportCsv(report)):report;
  }catch{return fail(req,reply,404,'NOT_FOUND','找不到指定題目或組別')}
 });
 }
 apps.teacher.get<{Params:{id:string}}>('/teacher/activities/:id/resolved-results',async(req,reply)=>{
  if(Object.keys(req.query as object).length)return fail(req,reply,400,'INVALID_QUERY','不接受額外查詢欄位');const owner=await ownedActivity(db,req,req.params.id,true);if(owner.status!==200)return fail(req,reply,owner.status,'ACTIVITY_ACCESS','請登入並使用自己的活動');return db.operation('results-snapshot',{id:req.params.id,teacherId:owner.session.teacher_id});
 });

 apps.teacher.get<{Params:{id:string};Querystring:{questionNo?:string;match?:string}}>('/teacher/activities/:id/clusters',async(req,reply)=>{
  if(Object.keys(req.query).some(k=>!['questionNo','match'].includes(k))||typeof req.query.questionNo!=='string'||!/^[1-9]\d*(?:（[1-9]\d*）)?$/.test(req.query.questionNo)||!['exact','similar'].includes(req.query.match??''))return fail(req,reply,400,'INVALID_ANALYSIS','請選擇有效題號及精確或相近比對');
  const owner=await ownedActivity(db,req,req.params.id,true);if(owner.status!==200)return fail(req,reply,owner.status,'ACTIVITY_ACCESS','請登入並使用自己的活動');
  const [a]=await db.execute<[{phase:string}]>([{sql:'SELECT phase FROM activity WHERE id=?',params:[req.params.id],mode:'get'}]);if(!['answer','results'].includes(a.phase))return fail(req,reply,409,'WRONG_PHASE','活動開始後才能分析');
  try{
   const snapshot=await db.operation<{submissionRevision:number;unitRevision:number;activityRevision:number;resultRevision:number;answers:ClusterAnswer[]}>('cluster-snapshot',{id:req.params.id,teacherId:owner.session.teacher_id,questionNo:req.query.questionNo});
   const exact=clusterAnswers(snapshot.answers,false);const result=req.query.match==='similar'&&snapshot.answers.length<=200&&exact.exactGroups.every(g=>Array.from(g.normalized).length<=128)?await pool.run(snapshot.answers):clusterAnswers(snapshot.answers,req.query.match==='similar');
   if((await ownedActivity(db,req,req.params.id,true)).status!==200)return fail(req,reply,401,'SESSION_REQUIRED','登入已變更，請重新登入');
   const [current]=await db.execute<[{submissionRevision:number}]>([{sql:'SELECT submission_revision AS submissionRevision FROM question_submission_version WHERE activity_id=? AND question_no=?',params:[req.params.id,req.query.questionNo],mode:'get'}]);
   return reply.header('Cache-Control','private, no-store').send({...result,unitRevision:snapshot.unitRevision,activityRevision:snapshot.activityRevision,resultRevision:snapshot.resultRevision,submissionRevision:snapshot.submissionRevision,currentSubmissionRevision:current.submissionRevision,stale:current.submissionRevision!==snapshot.submissionRevision});
  }catch(e){return fail(req,reply,e instanceof Error&&e.message==='ANALYSIS_BUSY'?503:409,'ANALYSIS_BUSY','分析正在處理或題目已變更，請稍後重新分析')}
 });

}
