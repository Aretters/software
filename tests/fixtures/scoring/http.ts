import {seedHistoricalActivity} from '../activity-history'
import {randomUUID} from 'node:crypto'
import {testApp} from '../teacher-onboarding/app'
import {ReceiveQueue} from '../../../apps/server/src/admission/fifo'
import {registerLiveRoutes} from '../../../apps/server/src/http/live-routes'
import {registerRoundRoutes} from '../../../apps/server/src/http/round-routes'
import {registerScoringRoutes} from '../../../apps/server/src/http/scoring-routes'
import {registerEndRoute} from '../../../apps/server/src/http/end-route'
import {registerViewRoutes} from '../../../apps/server/src/http/view-routes'
export async function scoringHttp(){
 const app=testApp(),queue=new ReceiveQueue();let now=10000
 registerLiveRoutes(app.entries,app.db,queue,()=>now)
 registerRoundRoutes(app.entries.teacher,app.db,queue,()=>now)
 registerScoringRoutes(app.entries.teacher,app.db,queue)
 registerEndRoute(app.entries.teacher,app.db,queue)
 registerViewRoutes(app.entries,app.db)
 const teacher=await app.account()
 const historical=await seedHistoricalActivity(app.db,teacher.cookie,{name:'計分課堂',requestId:randomUUID(),profile:'base'})
 const created={json:()=>historical}
 const activity=created.json(),id=activity.activityId
 await app.db.execute(Array.from({length:4},(_,i)=>({sql:'INSERT INTO question(activity_id,question_no,main_no,sheet_id,target_row,target_col) VALUES (?,?,?,1,?,0)',params:[id,String(i+1),String(i+1),i]})))
 async function request(role:'teacher'|'student',path:string,method:'GET'|'POST'|'PUT',payload?:object,cookie?:string,etag?:string){
  const host=`127.0.0.1:${role==='teacher'?4173:4174}`
  return app.entries[role].inject({method,url:path,payload,headers:{host,origin:`http://${host}`,...(cookie?{cookie}:{}),...(etag?{'if-none-match':etag}:{})}})
 }
 async function student(groupName:string){
  const joined=await app.req('/student/activities/join',{activityCode:activity.activityCode,groupName},undefined,'student')
  return {cookie:joined.cookies.map(c=>`${c.name}=${c.value}`).join('; '),...joined.json()}
 }
 const owner=(suffix:string,body:object={},method:'POST'|'PUT'='POST')=>request('teacher',`/teacher/activities/${id}/${suffix}`,method,body,teacher.cookie)
 return {...app,queue,teacher,id,activity,request,student,owner,setTime:(value:number)=>{now=value},opBody:(questionNo:string,expectedRevision:number)=>({questionNo,expectedRevision,requestId:randomUUID()})}
}
