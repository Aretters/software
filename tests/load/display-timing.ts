import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {ClassroomDatabase} from '../../apps/server/src/db/writer.ts'
import {ReceiveQueue} from '../../apps/server/src/admission/fifo.ts'
import {createEntries} from '../../apps/server/src/http/bootstrap.ts'
import {registerPrepareRoutes} from '../../apps/server/src/http/prepare-routes.ts'
import {registerLiveRoutes} from '../../apps/server/src/http/live-routes.ts'
import {registerViewRoutes} from '../../apps/server/src/http/view-routes.ts'
import {registerUnitRoutes} from '../../apps/server/src/http/unit-routes.ts'
import {registerScoringRoutes} from '../../apps/server/src/http/scoring-routes.ts'
import {registerEndRoute} from '../../apps/server/src/http/end-route.ts'
import {DisplayWorker} from '../../apps/server/src/sheets/display-worker.ts'
import {setDisplayAuthorization} from '../../apps/server/src/sheets/display-authorization.ts'
import {parseGuidedNotes,type Grid} from '../../apps/server/src/sheets/import.ts'
import type {GoogleSheets} from '../../apps/server/src/sheets/client.ts'

/**
 * SC-007 controlled sample (quickstart §8): one teacher, one activity, one tab, no queue, fake sheet with 100 ms latency.
 * Each sample times "desired committed" (submission/judgment accepted) → that version verified (synced) by readback,
 * including the ≥500 ms coalescing wait. Coalesced generations are reported separately and never counted as samples.
 * This is a local fake-sheet measurement, not evidence for real Google or Azure.
 */
const samples=Number(process.argv.find(a=>a.startsWith('--samples='))?.slice(10)??100)
const latency=Number(process.argv.find(a=>a.startsWith('--latency='))?.slice(10)??100)
process.env.OPERATION_INTENT_KEY??=randomBytes(32).toString('hex')
const grid:Grid={sheetId:1,cells:{B2:'題號',G2:'作答',B5:1,G5:'（1）',G6:'（2）'},merges:['G2:H2','B5:B6']}
let writes=0
const sheet={
 read:async()=>{await delay(latency);return structuredClone(grid)},
 write:async(_i:string,_t:string,rows:{cell:string;value:string|number|boolean}[])=>{await delay(latency);writes++;for(const r of rows)grid.cells[r.cell]=r.value},
 clear:async(_i:string,_t:string,cell:string)=>{await delay(latency);writes++;delete grid.cells[cell]},
} as unknown as GoogleSheets
setDisplayAuthorization(()=>true)
const db=new ClassroomDatabase(':memory:'),queue=new ReceiveQueue()
const entries=createEntries({teacherPort:4195,studentPort:4196,studentHost:'127.0.0.1'},apps=>{registerPrepareRoutes(apps,db,{username:'',passwordHash:''},queue);registerLiveRoutes(apps,db,queue);registerViewRoutes(apps,db);registerUnitRoutes(apps,db,queue);registerScoringRoutes(apps.teacher,db,queue);registerEndRoute(apps.teacher,db,queue)})
const worker=new DisplayWorker(db,()=>sheet,Date.now,25)
const call=async(role:'teacher'|'student',path:string,cookie?:string,payload?:object,method?:'PUT')=>{const host=`127.0.0.1:${role==='teacher'?4195:4196}`;const r=await entries[role].inject({method:method??(payload?'POST':'GET'),url:path,payload,headers:{host,origin:`http://${host}`,...(cookie?{cookie}:{})}});return {status:r.statusCode,body:r.json(),cookie:r.cookies.map(c=>`${c.name}=${c.value}`).join('; ')}}
try{
 await call('teacher','/teacher/register',undefined,{displayName:'計時',username:'timing',password:'timing-password',confirmPassword:'timing-password'})
 const teacher=(await call('teacher','/teacher/login',undefined,{username:'timing',password:'timing-password'})).cookie
 const activity=(await call('teacher','/teacher/activities',teacher,{name:'SC-007',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2})).body,base=`/teacher/activities/${activity.activityId}`
 const parsed=parseGuidedNotes(grid,2)
 for(const [ordinal,q] of parsed.questions.entries()){const [a]=await db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[activity.activityId],mode:'get'}]);await call('teacher',base+'/questions',teacher,{questionNo:q.questionNo,unitId:'1',ordinal,content:'題',kind:'short',expectedRevision:a.revision,requestId:randomUUID()})}
 await db.execute([{sql:'UPDATE activity SET spreadsheet_id=?,sheet_id=1,sheet_title=?,import_fingerprint=? WHERE id=?',params:['timing','學習單',parsed.fingerprint,activity.activityId]},...parsed.questions.map(q=>({sql:'UPDATE question SET sheet_id=1,target_row=?,target_col=?,baseline_cell=? WHERE activity_id=? AND question_no=?',params:[q.row,q.col,JSON.stringify(q.baseline),activity.activityId,q.questionNo]}))],true)
 assert.equal((await call('teacher',base+'/rules',teacher,{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:false,liveSheetEnabled:true,expectedRevision:0,requestId:randomUUID()},'PUT')).status,200)
 const groups:{id:string;cookie:string}[]=[]
 for(let i=0;i<samples;i++){const r=await call('student','/student/activities/join',undefined,{activityCode:activity.activityCode,groupName:'組'+i,groupPassword:'timing-password',confirmCreate:true});groups.push({id:r.body.groupId,cookie:r.cookie})}
 await call('teacher',base+'/start',teacher,{})
 worker.start()
 await call('teacher',base+'/units/open',teacher,{unitId:'1',expectedRevision:0,requestId:randomUUID()})
 const status=async()=>(await call('teacher',base+'/display-status',teacher)).body
 const waitSynced=async(revision:number)=>{for(;;){const s=await status();const item=s.items[0];if(item.syncState==='synced'&&item.lastVerifiedRevision!==null&&item.lastVerifiedRevision>=revision)return item.lastVerifiedRevision===revision;await delay(10)}}
 // Phase 1: every sample changes the displayed answer of question 1 by a single, isolated desired change.
 const timings:number[]=[];let coalesced=0
 await waitSynced((await status()).items[0].desiredRevision)
 await call('student',`/student/activities/${activity.activityId}/batches`,groups[0].cookie,{unitId:'1',requestId:randomUUID(),answers:parsed.questions.map(q=>({questionNo:q.questionNo,answerText:'第一份',wager:0}))})
 await waitSynced((await status()).items[0].desiredRevision)
 await call('teacher',base+'/units/close',teacher,{unitId:'1',expectedRevision:1,requestId:randomUUID()})
 await waitSynced((await status()).items[0].desiredRevision)
 for(let i=1;i<samples;i++)await call('student',`/student/activities/${activity.activityId}/batches`,groups[i].cookie,{unitId:'1',requestId:randomUUID(),answers:parsed.questions.map(q=>({questionNo:q.questionNo,answerText:'答案'+i,wager:0}))}).catch(()=>undefined)
 // Unit 1 was closed before the others answered: their late answers are refused, so each judgment flips the shown candidate.
 const [order]=await db.execute<[{groupId:string}[]]>([{sql:"SELECT group_id AS groupId FROM submission WHERE activity_id=? AND question_no='1（1）' ORDER BY receipt_seq",params:[activity.activityId],mode:'all'}])
 const toggles=Array.from({length:samples},(_,i)=>i%2===0?'correct':'pending')
 let revision=0
 for(const next of toggles){
  const [j]=await db.execute<[{revision:number}]>([{sql:"SELECT revision FROM judgment WHERE activity_id=? AND group_id=? AND question_no='1（1）'",params:[activity.activityId,order[0].groupId],mode:'get'}])
  const started=performance.now()
  const r=await call('teacher',base+'/judgments',teacher,{groupId:order[0].groupId,questionNo:'1（1）',status:next,expectedRevision:j.revision,requestId:randomUUID()},'PUT')
  if(r.status!==200)throw Error('judge failed '+JSON.stringify(r.body))
  revision=(await status()).items[0].desiredRevision
  if(await waitSynced(revision))timings.push(performance.now()-started);else coalesced++
 }
 timings.sort((a,b)=>a-b)
 const p=(q:number)=>Math.round(timings[Math.min(timings.length-1,Math.ceil(q*timings.length)-1)])
 const within5s=timings.filter(t=>t<=5000).length
 console.log(JSON.stringify({sample:'SC-007 controlled fake sheet',latencyMs:latency,samples:timings.length,coalesced,externalWrites:writes,p50:p(0.5),p95:p(0.95),max:Math.round(timings.at(-1)!),within5sRatio:within5s/timings.length,node:process.version},null,2))
 assert.ok(within5s/timings.length>=0.95,'SC-007 受控樣本 95% 須在5秒內讀回確認')
}finally{await worker.stop();await entries.close();await db.close()}
