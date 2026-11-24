import {test,expect,afterEach} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomHttp,responseCookie} from '../fixtures/enhancements/http'
import {registerExportRoute} from '../../apps/server/src/sheets/export-route'
import {parseGuidedNotes,type Grid} from '../../apps/server/src/sheets/import'
import {SheetsRequestError,type GoogleSheets} from '../../apps/server/src/sheets/client'
import {DisplayWorker} from '../../apps/server/src/sheets/display-worker'
import {setDisplayAuthorization} from '../../apps/server/src/sheets/display-authorization'

afterEach(()=>setDisplayAuthorization(()=>false))

function fakeSheet(){
 const grid:Grid={sheetId:1,cells:{B2:'題號',G2:'作答',B5:1,G5:'（1）',G6:'（2）',H5:7,H6:false,Z1:'非目標'},merges:['G2:H2','B5:B6']}
 const log:{writes:string[];reads:number;failWrite?:'network'|'auth';deny?:boolean}={writes:[],reads:0}
 const client={
  read:async()=>{log.reads++;if(log.deny)throw new SheetsRequestError(401,'Google 授權已失效，請重新授權');return structuredClone(grid)},
  write:async(_id:string,_title:string,rows:{cell:string;value:string|number|boolean}[])=>{if(log.failWrite==='auth')throw new SheetsRequestError(401,'Google 授權已失效，請重新授權');for(const row of rows){log.writes.push(row.cell);grid.cells[row.cell]=row.value}if(log.failWrite==='network')throw Error('response-lost')},
  clear:async(_id:string,_title:string,cell:string)=>{log.writes.push(cell);delete grid.cells[cell]},
 } as unknown as GoogleSheets
 return {grid,log,client}
}

async function liveClassroom(){
 const sheet=fakeSheet()
 setDisplayAuthorization(()=>true)
 const f=await classroomHttp(f=>registerExportRoute(f.entries.teacher,f.db,sheet.client)),base=`/teacher/activities/${f.id}`
 const parsed=parseGuidedNotes(sheet.grid,2)
 for(const [ordinal,q] of parsed.questions.entries())expect((await f.addQuestion({questionNo:q.questionNo,unitId:'1',ordinal,content:'請作答',kind:'short'})).statusCode).toBe(201)
 await f.db.execute([{sql:'UPDATE activity SET spreadsheet_id=?,sheet_id=1,sheet_title=?,import_fingerprint=? WHERE id=?',params:['test-sheet','測試',parsed.fingerprint,f.id]},...parsed.questions.map(q=>({sql:'UPDATE question SET sheet_id=1,target_row=?,target_col=?,baseline_cell=? WHERE activity_id=? AND question_no=?',params:[q.row,q.col,JSON.stringify(q.baseline),f.id,q.questionNo]}))],true)
 const worker=new DisplayWorker(f.db,()=>sheet.client,()=>Date.now()+60_000)
 const status=async()=>(await f.req(base+'/display-status',undefined,f.owner.cookie)).json()
 const rules=async(live:boolean,revision:number)=>f.put(base+'/rules',{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:false,liveSheetEnabled:live,expectedRevision:revision,requestId:randomUUID()})
 return {...f,...sheet,parsed,base,worker,status,rules,cells:parsed.questions.map(q=>q.cell)}
}

test('live display: fastest pending answer, wrong → next unrejected (3A), correct drops marker, all wrong restores typed baseline, then pause → formal export',async()=>{
 const f=await liveClassroom()
 try{
  const [H5,H6]=f.cells
  // Preflight: Google authorization is required and the destination is reserved before start.
  setDisplayAuthorization(()=>false)
  expect((await f.rules(true,0)).json().code).toBe('GOOGLE_AUTH_REQUIRED')
  setDisplayAuthorization(()=>true)
  expect((await f.rules(true,0)).statusCode).toBe(200)
  expect((await f.status()).reservationRevision).toBe(1)
  const groups:{id:string;cookie:string}[]=[]
  for(const name of ['A','B','C']){const r=await f.join(name);groups.push({id:r.json().groupId,cookie:responseCookie(r)})}
  expect((await f.req(f.base+'/start',{},f.owner.cookie)).statusCode).toBe(200)
  await f.worker.drain()
  // The start verifies the sheet without writing: baseline already matches.
  expect(f.log.writes).toEqual([]);expect((await f.status()).items.map((i:{syncState:string})=>i.syncState)).toEqual(['synced','synced'])
  await f.req(f.base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  const answers=['=A錯','B對','C另解']
  for(const [i,g] of groups.entries())expect((await f.req(`/student/activities/${f.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（1）',answerText:answers[i],wager:1},{questionNo:'1（2）',answerText:'理由'+i,wager:0}]},g.cookie,'student')).statusCode).toBe(200)
  await f.worker.drain()
  expect(f.grid.cells[H5]).toBe('[待確認] =A錯');expect(f.grid.cells[H6]).toBe('[待確認] 理由0');expect(f.grid.cells.Z1).toBe('非目標')
  const synced=await f.status()
  expect(synced.processedGeneration).toBe(synced.desiredGeneration)
  expect(synced.items.every((i:{syncState:string;provisional:boolean})=>i.syncState==='synced'&&i.provisional)).toBe(true)
  await f.req(f.base+'/units/close',{unitId:'1',expectedRevision:1,requestId:randomUUID()},f.owner.cookie)
  const judge=(g:number,status:string,revision:number)=>f.put(f.base+'/judgments',{groupId:groups[g].id,questionNo:'1（1）',status,expectedRevision:revision,requestId:randomUUID()})
  // A wrong, B still pending → show B marked pending, never skip to a later answer.
  expect((await judge(0,'incorrect',0)).statusCode).toBe(200)
  await f.worker.drain();expect(f.grid.cells[H5]).toBe('[待確認] B對')
  expect((await judge(1,'correct',0)).statusCode).toBe(200)
  await f.worker.drain();expect(f.grid.cells[H5]).toBe('B對')
  expect((await judge(1,'incorrect',1)).statusCode).toBe(200);expect((await judge(2,'incorrect',0)).statusCode).toBe(200)
  await f.worker.drain();expect(f.grid.cells[H5]).toBe(7)
  expect((await f.status()).items[0]).toMatchObject({syncState:'synced',provisional:false})
  expect((await judge(1,'correct',2)).statusCode).toBe(200)
  await f.req(f.base+'/end',{},f.owner.cookie)
  await f.worker.drain();expect(f.grid.cells[H5]).toBe('B對')
  // Formal export must wait until display is paused; pause is versioned by the reservation.
  const view=(await f.req(f.base+'/view',undefined,f.owner.cookie)).json()
  const blocked=await f.req(f.base+'/export',{requestId:randomUUID(),expectedResultRevision:view.resultRevision},f.owner.cookie)
  expect([blocked.statusCode,blocked.json().code]).toEqual([409,'DISPLAY_NOT_DRAINED'])
  expect((await f.req(f.base+'/display/pause',{requestId:randomUUID(),expectedRevision:0},f.owner.cookie)).json().code).toBe('VERSION_CONFLICT')
  const pause={requestId:randomUUID(),expectedRevision:1}
  expect((await f.req(f.base+'/display/pause',pause,f.owner.cookie)).json()).toMatchObject({paused:true,draining:false})
  expect((await f.req(f.base+'/display/pause',pause,f.owner.cookie)).statusCode).toBe(200)
  const formal=await f.req(f.base+'/export',{requestId:randomUUID(),expectedResultRevision:view.resultRevision},f.owner.cookie)
  expect(formal.json().status).toBe('success')
  expect(f.grid.cells[H5]).toBe('B對');expect(f.grid.cells[H6]).toBe(false);expect(f.grid.cells.Z1).toBe('非目標')
  // Students never see display bookkeeping; the owner releases explicitly.
  expect((await f.req(`/student/activities/${f.id}/view`,undefined,groups[0].cookie,'student')).body).not.toContain('待確認')
  expect((await f.req(f.base+'/display/release',{requestId:randomUUID(),expectedRevision:1},f.owner.cookie)).json()).toMatchObject({released:true,reservationRevision:2})
  expect((await f.status()).released).toBe(true)
 }finally{await f.close()}
},20000)

test('lost write response becomes unknown: destination barrier persists, local grading continues, formal export and recovery stay locked',async()=>{
 const f=await liveClassroom()
 try{
  const [H5]=f.cells
  await f.rules(true,0)
  const a=await f.join('A'),cookie=responseCookie(a)
  await f.req(f.base+'/start',{},f.owner.cookie);await f.worker.drain()
  await f.req(f.base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  f.log.failWrite='network'
  await f.req(`/student/activities/${f.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（1）',answerText:'甲',wager:2},{questionNo:'1（2）',answerText:'乙',wager:0}]},cookie,'student')
  await f.worker.drain()
  const unknown=await f.status()
  expect(unknown.operationStatus).toBe('unknown');expect(unknown.items.every((i:{syncState:string})=>i.syncState==='blocked-unknown')).toBe(true)
  const writes=f.log.writes.length
  f.log.failWrite=undefined
  // Local work continues: closing and judging only move the desired state.
  await f.req(f.base+'/units/close',{unitId:'1',expectedRevision:1,requestId:randomUUID()},f.owner.cookie)
  expect((await f.put(f.base+'/judgments',{groupId:a.json().groupId,questionNo:'1（1）',status:'correct',expectedRevision:0,requestId:randomUUID()})).statusCode).toBe(200)
  await f.worker.drain()
  expect(f.log.writes).toHaveLength(writes)
  const later=await f.status()
  expect(later.desiredGeneration).toBeGreaterThan(later.processedGeneration)
  // Even though the cell reads back as the expected text, there is no terminal evidence: stay unknown.
  expect(f.grid.cells[H5]).toBe('[待確認] 甲')
  const recovery=await f.req(f.base+'/export-recovery',{operationId:unknown.operationId,requestId:randomUUID()},f.owner.cookie)
  expect(recovery.json().status).toBe('unknown')
  await f.req(f.base+'/end',{},f.owner.cookie)
  expect((await f.req(f.base+'/display/pause',{requestId:randomUUID(),expectedRevision:1},f.owner.cookie)).statusCode).toBe(200)
  const view=(await f.req(f.base+'/view',undefined,f.owner.cookie)).json()
  expect((await f.req(f.base+'/export',{requestId:randomUUID(),expectedResultRevision:view.resultRevision},f.owner.cookie)).json().code).toBe('EXPORT_UNKNOWN')
  expect((await f.req(f.base+'/display/release',{requestId:randomUUID(),expectedRevision:1},f.owner.cookie)).json().code).toBe('DESTINATION_IN_USE')
 }finally{await f.close()}
},20000)

test('expired authorization and third-party edits stop external writes but never block local receipts; retry resumes safely',async()=>{
 const f=await liveClassroom()
 try{
  const [H5]=f.cells
  await f.rules(true,0)
  const a=await f.join('A'),cookie=responseCookie(a)
  await f.req(f.base+'/start',{},f.owner.cookie);await f.worker.drain()
  await f.req(f.base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  f.log.deny=true
  expect((await f.req(`/student/activities/${f.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（1）',answerText:'甲',wager:2},{questionNo:'1（2）',answerText:'乙',wager:0}]},cookie,'student')).statusCode).toBe(200)
  await f.worker.drain()
  expect((await f.status()).items.map((i:{syncState:string})=>i.syncState)).toEqual(['blocked-auth','blocked-auth'])
  expect(f.log.writes).toEqual([])
  // Someone edits the answer cell by hand: the next attempt refuses to overwrite it.
  f.log.deny=false;f.grid.cells[H5]='老師手寫'
  await f.db.execute([{sql:"UPDATE display_outbox SET next_attempt_at=1 WHERE activity_id=?",params:[f.id]}])
  await f.worker.drain()
  expect(f.grid.cells[H5]).toBe('老師手寫');expect(f.log.writes).toEqual([])
  expect((await f.status()).items[0].syncState).toBe('blocked-unknown')
  // Restoring the cell lets the bounded retry continue with the latest desired value.
  f.grid.cells[H5]=7
  await f.db.execute([{sql:"UPDATE display_outbox SET next_attempt_at=1 WHERE activity_id=?",params:[f.id]}])
  await f.worker.drain()
  expect(f.grid.cells[H5]).toBe('[待確認] 甲')
  expect((await f.status()).items.every((i:{syncState:string})=>i.syncState==='synced')).toBe(true)
 }finally{await f.close()}
},20000)

test('a second activity cannot enable display or formally write to a reserved tab',async()=>{
 const f=await liveClassroom()
 try{
  await f.rules(true,0)
  const other=await f.req('/teacher/activities',{name:'同分頁',requestId:randomUUID(),rulesVersion:'classroom-v1'},f.owner.cookie),otherId=other.json().activityId
  await f.req(`/teacher/activities/${otherId}/questions`,{questionNo:'1',unitId:'1',ordinal:0,content:'題',kind:'short',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  await f.db.execute([{sql:"UPDATE activity SET spreadsheet_id='test-sheet',sheet_id=1,sheet_title='測試',import_fingerprint='x' WHERE id=?",params:[otherId]},{sql:"UPDATE question SET sheet_id=1,target_row=20,target_col=7 WHERE activity_id=?",params:[otherId]}],true)
  const [r]=await f.db.execute<[{revision:number}]>([{sql:'SELECT rules_revision AS revision FROM activity_rules WHERE activity_id=?',params:[otherId],mode:'get'}])
  const denied=await f.put(`/teacher/activities/${otherId}/rules`,{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:false,liveSheetEnabled:true,expectedRevision:r.revision,requestId:randomUUID()})
  expect([denied.statusCode,denied.json().code]).toEqual([409,'DESTINATION_IN_USE'])
  // Turning display off in prepare releases the reservation for others.
  expect((await f.rules(false,1)).statusCode).toBe(200)
  expect((await f.put(`/teacher/activities/${otherId}/rules`,{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:false,liveSheetEnabled:true,expectedRevision:r.revision,requestId:randomUUID()})).statusCode).toBe(200)
 }finally{await f.close()}
},20000)
