import {randomUUID} from 'node:crypto'
import {classroomHttp,responseCookie} from './http'

type Question={questionNo:string;unitId?:string;kind?:'short'|'single-choice'|'multiple-choice';content?:string;options?:{optionId:string;text:string}[];correctOptionId?:string;correctOptionIds?:string[];referenceAnswer?:string}
export type FlowOptions={edition?:1|2;questions:Question[];groups?:string[];opening?:'sequential'|'all';priority?:'lowest-current'|'previous-final'|'none';publicScores?:boolean;rules?:boolean}

/** A started-or-not 006 activity driven only through HTTP, with readable helpers for unit, answer and judging steps. */
export async function classroomFlow(options:FlowOptions,extend?:Parameters<typeof classroomHttp>[0]){
 const f=await classroomHttp(extend,options.edition===2?{rulesEdition:2}:{}),base=`/teacher/activities/${f.id}`
 try{
  for(const [ordinal,q] of options.questions.entries()){
   const r=await f.addQuestion({questionNo:q.questionNo,unitId:q.unitId??q.questionNo.replace(/（.*$/,''),ordinal,content:q.content??'題目'+q.questionNo,kind:q.kind??'short',...(q.options?{options:q.options,...(q.correctOptionIds?{correctOptionIds:q.correctOptionIds}:{correctOptionId:q.correctOptionId})}:{}),...(q.referenceAnswer!==undefined?{referenceAnswer:q.referenceAnswer}:{})})
   if(r.statusCode!==201)throw Error('question fixture failed: '+r.body)
  }
  const rules=async(body:Record<string,unknown>)=>{const [r]=await f.db.execute<[{v:number}]>([{sql:'SELECT rules_revision AS v FROM activity_rules WHERE activity_id=?',params:[f.id],mode:'get'}]);return f.put(base+'/rules',{openingMode:options.opening??'sequential',priorityPolicy:options.priority??((options.opening??'sequential')==='sequential'?'lowest-current':'none'),publicScoresEnabled:options.publicScores??true,liveSheetEnabled:false,expectedRevision:r.v,requestId:randomUUID(),...body})}
  if(options.rules!==false){const r=await rules({});if(r.statusCode!==200)throw Error('rules fixture failed: '+r.body)}
  const groups=new Map<string,{id:string;cookie:string}>()
  const join=async(name:string,password='group-test-password')=>{const r=await f.join(name,password);if(r.statusCode===201)groups.set(name,{id:r.json().groupId,cookie:responseCookie(r)});return r}
  for(const name of options.groups??[])await join(name)
  const unitRevision=async(unitId:string)=>{const [u]=await f.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM question_unit WHERE activity_id=? AND id=?',params:[f.id,unitId],mode:'get'}]);return u.revision}
  const judgmentRevision=async(group:string,questionNo:string)=>{const [j]=await f.db.execute<[{revision:number}|undefined]>([{sql:'SELECT revision FROM judgment WHERE activity_id=? AND group_id=? AND question_no=?',params:[f.id,groups.get(group)!.id,questionNo],mode:'get'}]);return j?.revision??0}
  return {...f,base,groups,join,rules,unitRevision,responseCookie,
   start:()=>f.req(base+'/start',{},f.owner.cookie),
   end:()=>f.req(base+'/end',{},f.owner.cookie),
   openUnit:async(unitId:string)=>f.req(base+'/units/open',{unitId,expectedRevision:await unitRevision(unitId),requestId:randomUUID()},f.owner.cookie),
   closeUnit:async(unitId:string,requestId=randomUUID())=>f.req(base+'/units/close',{unitId,expectedRevision:await unitRevision(unitId),requestId},f.owner.cookie),
   submit:(group:string,unitId:string,answers:Record<string,unknown>[],requestId=randomUUID(),cookie=groups.get(group)!.cookie)=>f.req(`/student/activities/${f.id}/batches`,{unitId,requestId,answers},cookie,'student'),
   judge:async(group:string,questionNo:string,status:string)=>f.put(base+'/judgments',{groupId:groups.get(group)!.id,questionNo,status,expectedRevision:await judgmentRevision(group,questionNo),requestId:randomUUID()}),
   teacherView:async()=>(await f.req(base+'/view',undefined,f.owner.cookie)).json(),
   studentView:async(group:string)=>(await f.req(`/student/activities/${f.id}/view`,undefined,groups.get(group)!.cookie,'student')).json(),
   leaderboard:async(group?:string)=>group?f.req(`/student/activities/${f.id}/leaderboard`,undefined,groups.get(group)!.cookie,'student'):f.req(base+'/leaderboard',undefined,f.owner.cookie),
   totals:async()=>Object.fromEntries(((await f.req(base+'/view',undefined,f.owner.cookie)).json().groups as {name:string;totalScore:number}[]).map(g=>[g.name,g.totalScore])),
   eligible:async(unitId:string)=>{const [rows]=await f.db.execute<[{name:string}[]]>([{sql:'SELECT g.display_name AS name FROM unit_priority_group p JOIN activity_group g ON g.activity_id=p.activity_id AND g.id=p.group_id WHERE p.activity_id=? AND p.unit_id=? ORDER BY g.display_name',params:[f.id,unitId],mode:'all'}]);return rows.map(r=>r.name)},
   setTime:async(sql:string,params:(string|number|null)[])=>f.db.execute([{sql,params}]),
  }
 }catch(error){await f.close();throw error}
}
export const short=(questionNo:string,answerText:string,wager=0)=>({questionNo,answerText,wager})
export const choice=(questionNo:string,optionId:string,wager=0)=>({questionNo,optionId,wager})
export const options=[{optionId:'a',text:'甲'},{optionId:'b',text:'乙'},{optionId:'c',text:'丙'}]
