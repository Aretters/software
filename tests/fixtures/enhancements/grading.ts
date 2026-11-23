import {randomUUID} from 'node:crypto'
import {classroomHttp,responseCookie} from './http'

export async function gradingHttp(results=true){
 const f=await classroomHttp(),base=`/teacher/activities/${f.id}`
 try{
  await f.put(base+'/rules',{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:true,liveSheetEnabled:false,expectedRevision:0,requestId:randomUUID()})
  for(const [ordinal,questionNo] of ['1（1）','1（2）'].entries()){
   const r=await f.addQuestion({questionNo,unitId:'1',ordinal,content:'請回答',kind:'short'});if(r.statusCode!==201)throw Error('question fixture failed')
  }
  const groups:{id:string;name:string;cookie:string}[]=[]
  for(const name of ['A','B','C','D','E']){const r=await f.join(name);if(r.statusCode!==201)throw Error('join fixture failed');groups.push({id:r.json().groupId,name,cookie:responseCookie(r)})}
  await f.req(base+'/start',{},f.owner.cookie)
  await f.req(base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  const receipts:Record<string,unknown>[]=[]
  for(const [i,g] of groups.entries()){
   const body={unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（1）',answerText:'答案'+g.name,wager:[3,0,2,1,3][i]},{questionNo:'1（2）',answerText:'原因'+g.name,wager:0}]};receipts.push(body)
   const r=await f.req(`/student/activities/${f.id}/batches`,body,g.cookie,'student')
   if(r.statusCode!==200)throw Error('submit fixture failed')
  }
  await f.req(base+'/units/close',{unitId:'1',expectedRevision:1,requestId:randomUUID()},f.owner.cookie)
  if(results)await f.req(base+'/end',{},f.owner.cookie)
  return {...f,base,groups,receipts,
   judge(index:number,status:string,revision:number){return f.put(base+'/judgments',{groupId:groups[index].id,questionNo:'1（1）',status,expectedRevision:revision,requestId:randomUUID()})},
   batch(indices:number[],status:string,revision:number,requestId=randomUUID()){return f.req(base+'/grading-batches',{questionNo:'1（1）',status,targets:indices.map(i=>({groupId:groups[i].id,expectedJudgmentRevision:revision})),requestId},f.owner.cookie)}
  }
 }catch(error){await f.close();throw error}
}
