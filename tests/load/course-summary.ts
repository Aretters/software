import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {createToken} from '../../apps/server/src/auth/session.ts'
import type {ClassroomDatabase} from '../../apps/server/src/db/writer.ts'

let fixtureCode=800000

/** [009-ROW4] Deterministic fixture shape (seed 009); no external services. */
export async function courseSummaryLoad(db:ClassroomDatabase,activityId:string,users:number,port:number){
 const course=randomUUID(),owner=randomUUID(),tokens=Array.from({length:users},createToken)
 const statements:{sql:string;params?:any[]}[]=[
  {sql:"INSERT INTO google_identity(id,sub,created_at) VALUES (?, ?,1)",params:[owner,'sub-'+owner]},
  {sql:"INSERT INTO course VALUES (?,?,'009 load',?,'load-teacher',1)",params:[course,course.replaceAll('-','').slice(0,10),owner]},
  {sql:'UPDATE activity SET course_id=? WHERE id=?',params:[course,activityId]},
 ]
 for(let g=0;g<10;g++)statements.push({sql:"INSERT INTO course_group VALUES (?, ?, ?, ?, 'fixture-only',1,1,1)",params:[course,'g'+g,'group'+g,'group'+g]})
 for(let i=0;i<users;i++){
  const identity=randomUUID(),membership=randomUUID()
  statements.push({sql:'INSERT INTO google_identity(id,sub,created_at) VALUES (?,?,1)',params:[identity,'sub-'+identity]},
   {sql:'INSERT INTO course_membership VALUES (?,?,?,?,1,NULL)',params:[membership,course,'g'+i%10,identity]},
   {sql:"INSERT INTO history_session VALUES (?,?,'student',?,NULL)",params:[tokens[i].hash,identity,tokens[i].expires]})
 }
 for(let a=0;a<99;a++){
  const id=randomUUID()
  statements.push({sql:"INSERT INTO activity(id,activity_code,owner_teacher_id,course_id,name) VALUES (?,?,'load-teacher',?,'009 fixture')",params:[id,String(fixtureCode++),course]})
  if(a<69)for(let g=0;g<10;g++)statements.push({sql:'INSERT INTO activity_group VALUES (?,?,?,?)',params:[id,'g'+g,'group'+g,'group'+g]})
  for(let u=1;u<=10;u++){
   statements.push({sql:"INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES (?,?,'group',?,?)",params:[id,String(u),String(u),u-1]})
   for(let child=1;child<=2;child++){
    const q=`${u}（${child}）`
    statements.push({sql:'INSERT INTO question(activity_id,question_no,main_no,sub_no) VALUES (?,?,?,?)',params:[id,q,String(u),String(child)]},
     {sql:'INSERT INTO unit_membership VALUES (?,?,?,?)',params:[id,String(u),q,child-1]})
   }
   if(a<40)statements.push({sql:'INSERT INTO published_unit_state VALUES (?,?,1,1)',params:[id,String(u)]})
  }
 }
 await db.execute(statements,true)
 const samples:{status:number;ms:number}[]=[],pending:Promise<void>[]=[]
 const read=async(i:number)=>{
  const started=performance.now(),res=await fetch(`http://127.0.0.1:${port}/student/courses/${course}`,{headers:{cookie:`buzzer_history_student=${tokens[i%users].token}`},signal:AbortSignal.timeout(10000)})
  const body=await res.json() as any
  assert.equal(res.status,200);assert.equal(body.mySummary.groupId,'g'+i%10);assert.equal(body.mySummary.activities.length,100)
  assert.equal(body.mySummary.publishedTotalScore,body.mySummary.activities.reduce((n:number,a:any)=>n+(a.totalScore??0),0))
  assert.ok(body.mySummary.activities.every((a:any)=>a.publication==='published'||a.totalScore===null))
  samples.push({status:res.status,ms:performance.now()-started})
 }
 let stopped=false
 const started=performance.now(),interval=5000/users
 const loop=(async()=>{for(let tick=0;!stopped;tick++){
  await delay(Math.max(0,started+tick*interval-performance.now()))
  if(stopped)break
  pending.push(read(tick).catch(error=>{failure??=error}))
 }})()
 let failure:unknown
 return {async stop(minimumMs=0){await delay(Math.max(0,started+minimumMs-performance.now()));stopped=true;await loop;await Promise.all(pending);if(failure)throw failure;assert.ok(samples.length>=users*3||minimumMs===0);return {seed:'009',activities:100,unitsPerActivity:10,children:2,users,summaryTargetRps:users/5,summaryRequests:samples.length,summaryP95Ms:Math.ceil(samples.map(s=>s.ms).sort((a,b)=>a-b)[Math.max(0,Math.ceil(samples.length*.95)-1)]??0)}}}
}
