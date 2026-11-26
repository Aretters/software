import assert from 'node:assert/strict'
import {randomBytes,randomUUID,scryptSync} from 'node:crypto'
import {ClassroomDatabase} from '../db/writer.ts'
import {ReceiveQueue} from '../admission/fifo.ts'
import {createEntries} from '../http/bootstrap.ts'
import {registerPrepareRoutes} from '../http/prepare-routes.ts'
import {registerLiveRoutes} from '../http/live-routes.ts'
import {registerEndRoute} from '../http/end-route.ts'
import {registerUnitRoutes} from '../http/unit-routes.ts'
import {registerScoringRoutes} from '../http/scoring-routes.ts'
import {registerImportRoutes} from './import-route.ts'
import {registerExportRoute} from './export-route.ts'
import {DisplayWorker} from './display-worker.ts'
import {setDisplayAuthorization} from './display-authorization.ts'
import type {GoogleSheets} from './client.ts'
import type {DesktopSheetsOAuth} from './oauth.ts'

type Grid=Awaited<ReturnType<GoogleSheets['read']>>

/**
 * 006 manual verification (only with --classroom, after the owner's explicit consent and authorization):
 * live display shows the fastest answer as pending, falls back after a wrong judgment, drops the marker when judged correct,
 * then pause → formal export → readback → restore G5. Unknown results are never retried or restored blindly.
 */
export async function verifyClassroom(sheets:GoogleSheets,oauth:DesktopSheetsOAuth,id:string,title:string,before:Grid){
 const db=new ClassroomDatabase(':memory:'),queue=new ReceiveQueue()
 const password=randomBytes(24).toString('base64url'),salt=randomBytes(16)
 const passwordHash=`scrypt:${salt.toString('hex')}:${scryptSync(password,salt,64).toString('hex')}`
 process.env.OPERATION_INTENT_KEY??=randomBytes(32).toString('hex')
 setDisplayAuthorization(()=>Boolean(oauth.bearerToken))
 const entries=createEntries({teacherPort:4173,studentPort:4174,studentHost:'127.0.0.1'},apps=>{
  registerPrepareRoutes(apps,db,{username:'驗收',passwordHash},queue);registerLiveRoutes(apps,db,queue);registerUnitRoutes(apps,db,queue);registerScoringRoutes(apps.teacher,db,queue);registerEndRoute(apps.teacher,db,queue)
  registerImportRoutes(apps.teacher,db,oauth,sheets,'');registerExportRoute(apps.teacher,db,sheets)
 })
 const worker=new DisplayWorker(db,()=>sheets,()=>Date.now()+1000)
 async function call(role:'teacher'|'student',path:string,payload:object|undefined,expected:number,cookie?:string,method?:'POST'|'PUT'|'GET'){
  const host=role==='teacher'?'127.0.0.1:4173':'127.0.0.1:4174'
  const response=await entries[role].inject({method:method??(payload?'POST':'GET'),url:path,payload,headers:{host,origin:`http://${host}`,...(cookie?{cookie}:{})}})
  if(response.statusCode!==expected)throw new Error(`${path.split('/').at(-1)}：${response.json().message??'失敗'}`)
  const issued=response.cookies[0]
  return {body:response.json(),cookie:issued?`${issued.name}=${issued.value}`:undefined}
 }
 const testAnswer=`006 測試 ${randomBytes(4).toString('hex')}`
 let attempted=false,confirmed=false
 const G5=async()=>(await sheets.read(id,title)).cells.G5
 try{
  const {cookie}=await call('teacher','/teacher/session',{username:'驗收',password},200)
  const {body:activity}=await call('teacher','/teacher/activities',{name:'006 即時展示驗收',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2},201,cookie)
  const teacher=`/teacher/activities/${activity.activityId}`
  await call('teacher',teacher+'/import',{spreadsheetId:id,sheetName:title,expectedCount:6},200,cookie)
  const [rows]=await db.execute<[{question_no:string;main_no:string}[]]>([{sql:'SELECT question_no,main_no FROM question WHERE activity_id=? ORDER BY target_row,target_col',params:[activity.activityId],mode:'all'}])
  for(const [ordinal,q] of rows.entries()){
   const [a]=await db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[activity.activityId],mode:'get'}])
   await call('teacher',teacher+'/questions',{questionNo:q.question_no,unitId:q.main_no,ordinal,content:'006 驗收題',kind:'short',expectedRevision:a.revision,requestId:randomUUID()},201,cookie)
  }
  await call('teacher',teacher+'/rules',{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:false,liveSheetEnabled:true,expectedRevision:0,requestId:randomUUID()},200,cookie,'PUT')
  const join=(groupName:string)=>call('student','/student/activities/join',{activityCode:activity.activityCode,groupName,groupPassword:randomBytes(9).toString('base64url'),confirmCreate:true},201)
  const first=await join('驗收組'),fallback=await join('遞補驗收組')
  assert.ok(JSON.stringify(await sheets.read(id,title))===JSON.stringify(before),'開始前工作表已變更，停止寫入')
  await call('teacher',teacher+'/start',{},200,cookie)
  await call('teacher',teacher+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},200,cookie)
  attempted=true
  await call('student',`/student/activities/${activity.activityId}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',answerText:'首收判錯測試',wager:0}]},200,first.cookie)
  await call('student',`/student/activities/${activity.activityId}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',answerText:testAnswer,wager:0}]},200,fallback.cookie)
  const settle=async(expected:unknown,step:string)=>{await new Promise(r=>setTimeout(r,600));await worker.drain();const status=(await call('teacher',teacher+'/display-status',undefined,200,cookie)).body;assert.notEqual(status.operationStatus,'unknown','展示寫入結果不明，停止驗收並保留查核');assert.equal(await G5(),expected,step+'：G5 讀回不符')}
  await settle('[待確認] 首收判錯測試','最快答案暫定展示')
  await call('teacher',teacher+'/units/close',{unitId:'1',expectedRevision:1,requestId:randomUUID()},200,cookie)
  await call('teacher',teacher+'/judgments',{groupId:first.body.groupId,questionNo:'1',status:'incorrect',expectedRevision:0,requestId:randomUUID()},200,cookie,'PUT')
  await settle('[待確認] '+testAnswer,'判錯後遞補下一份未判錯答案')
  await call('teacher',teacher+'/judgments',{groupId:fallback.body.groupId,questionNo:'1',status:'correct',expectedRevision:0,requestId:randomUUID()},200,cookie,'PUT')
  await settle(testAnswer,'判對後移除待確認標記')
  await call('teacher',teacher+'/end',{},200,cookie)
  await worker.drain()
  const status=(await call('teacher',teacher+'/display-status',undefined,200,cookie)).body
  await call('teacher',teacher+'/display/pause',{requestId:randomUUID(),expectedRevision:status.reservationRevision},200,cookie)
  const view=(await call('teacher',teacher+'/view',undefined,200,cookie)).body
  const result=await call('teacher',teacher+'/export',{expectedResultRevision:view.resultRevision,requestId:randomUUID()},200,cookie)
  assert.equal(result.body.status,'success','正式寫回未能確認，保持待查核，禁止盲目重試或還原')
  confirmed=true
  const after=await sheets.read(id,title)
  assert.equal(after.cells.G5,testAnswer,'正式寫回讀回不符')
  delete after.cells.G5
  assert.ok(JSON.stringify(after)===JSON.stringify(before),'發現 G5 以外的儲存格或版面變更')
  await call('teacher',teacher+'/display/release',{requestId:randomUUID(),expectedRevision:status.reservationRevision},200,cookie)
  console.log('006：暫定展示、判錯遞補、判對去標記、暫停後正式寫回及讀回通過，只有 G5 改變。')
 }finally{
  try{
   if(attempted&&!confirmed){
    const unknown=await db.execute<[{n:number}]>([{sql:"SELECT COUNT(*) AS n FROM verified_export WHERE status='unknown'",mode:'get'}])
    if(unknown[0].n)throw new Error('外部寫入結果不明，本指令未自動清除或重寫，請先查核舊寫入是否已終止')
   }
   if(attempted){
    const current=await G5()
    if(current===testAnswer||current==='[待確認] '+testAnswer||current==='[待確認] 首收判錯測試')await sheets.clear(id,title,'G5')
    else if(current!==undefined)throw new Error('G5 有其他內容，未覆蓋，請手動核對')
    const restored=await sheets.read(id,title)
    assert.ok(JSON.stringify(restored)===JSON.stringify(before),'還原後的工作表與原始快照不一致，請核對單題版 G5')
    console.log('單題版 G5 已確認還原。')
   }
  }finally{await worker.stop();await entries.close();await db.close()}
 }
}
