import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomHttp,responseCookie} from '../fixtures/enhancements/http'
import {registerExportRoute} from '../../apps/server/src/sheets/export-route'
import {parseGuidedNotes,type Grid} from '../../apps/server/src/sheets/import'
import type {GoogleSheets} from '../../apps/server/src/sheets/client'

test('006 explicit formal export uses current judged winners, RAW text, readback, typed restoration and same-tab protection',async()=>{
 const grid:Grid={sheetId:1,cells:{B2:'題號',G2:'作答',B5:1,G5:'（1）',G6:'（2）',H5:7,H6:false,Z1:'非目標'},merges:['G2:H2','B5:B6']}
 let failWrite=false
 const writes:string[]=[]
 const fake={read:async()=>structuredClone(grid),write:async(_id:string,_title:string,rows:{cell:string;value:string|number|boolean}[])=>{for(const row of rows){writes.push(row.cell);grid.cells[row.cell]=row.value}if(failWrite)throw Error('response-lost')},clear:async(_id:string,_title:string,cell:string)=>{writes.push(cell);delete grid.cells[cell]}} as unknown as GoogleSheets
 const f=await classroomHttp(f=>registerExportRoute(f.entries.teacher,f.db,fake)),base=`/teacher/activities/${f.id}`
 try{
  const parsed=parseGuidedNotes(grid,2)
  for(const [ordinal,q] of parsed.questions.entries())expect((await f.addQuestion({questionNo:q.questionNo,unitId:'1',ordinal,content:'單選',kind:'single-choice',options:[{optionId:'a',text:'=原樣文字'},{optionId:'b',text:'其他'}],correctOptionId:'a'})).statusCode).toBe(201)
  await f.db.execute([{sql:'UPDATE activity SET spreadsheet_id=?,sheet_id=1,sheet_title=?,import_fingerprint=? WHERE id=?',params:['test-sheet','測試',parsed.fingerprint,f.id]},...parsed.questions.map(q=>({sql:'UPDATE question SET sheet_id=1,target_row=?,target_col=?,baseline_cell=? WHERE activity_id=? AND question_no=?',params:[q.row,q.col,JSON.stringify(q.baseline),f.id,q.questionNo]}))],true)
  const joined=await f.join('A'),group=joined.json().groupId,cookie=responseCookie(joined)
  await f.req(base+'/start',{},f.owner.cookie);await f.req(base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  await f.req(`/student/activities/${f.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:parsed.questions.map(q=>({questionNo:q.questionNo,optionId:'a',wager:0}))},cookie,'student')
  await f.req(base+'/end',{},f.owner.cookie)
  const exportBody={requestId:randomUUID(),expectedResultRevision:1}
  const first=await f.req(base+'/export',exportBody,f.owner.cookie);expect(first.statusCode).toBe(200);expect(first.json().status).toBe('success')
  expect(grid.cells[parsed.questions[0].cell]).toBe('=原樣文字');expect(grid.cells[parsed.questions[1].cell]).toBe('=原樣文字');expect(grid.cells.Z1).toBe('非目標')
  const count=writes.length;expect((await f.req(base+'/export',exportBody,f.owner.cookie)).json().status).toBe('success');expect(writes).toHaveLength(count)
  expect((await f.req(base+'/export',{requestId:randomUUID(),expectedResultRevision:1},f.other.cookie)).statusCode).toBe(404)
  expect((await f.put(base+'/judgments',{questionNo:'1（1）',groupId:group,status:'incorrect',expectedRevision:1,requestId:randomUUID()})).statusCode).toBe(200)
  expect((await f.req(base+'/export',{requestId:randomUUID(),expectedResultRevision:2},f.owner.cookie)).json().status).toBe('success')
  expect(grid.cells[parsed.questions[0].cell]).toBe(parsed.questions[0].baseline??undefined);expect(grid.cells[parsed.questions[1].cell]).toBe('=原樣文字')
  await f.db.execute([{sql:"INSERT INTO activity(id,activity_code,name,owner_teacher_id,spreadsheet_id,sheet_id) SELECT 'other-tab-owner','998877','他場',owner_teacher_id,'test-sheet',1 FROM activity WHERE id=?",params:[f.id]},{sql:"INSERT INTO export_attempt VALUES ('unresolved','other-tab-owner','digest',1,'unknown')"}],true)
  const blocked=await f.req(base+'/export',{requestId:randomUUID(),expectedResultRevision:2},f.owner.cookie)
  expect(blocked.statusCode).toBe(409);expect(blocked.json().code).toBe('DESTINATION_IN_USE');expect(grid.cells.Z1).toBe('非目標')
  await f.db.execute([{sql:"UPDATE export_attempt SET status='success' WHERE id='unresolved'"}])
  await f.put(base+'/judgments',{questionNo:'1（1）',groupId:group,status:'correct',expectedRevision:2,requestId:randomUUID()})
  failWrite=true
  const unknown=await f.req(base+'/export',{requestId:randomUUID(),expectedResultRevision:3},f.owner.cookie)
  expect(unknown.json().status).toBe('unknown')
  const teacherView=(await f.req(base+'/view',undefined,f.owner.cookie)).json()
  expect(teacherView.exportStatus).toBe('unknown');expect(teacherView.exportOperationId).toBe(unknown.json().operationId)
  expect((await f.req(`/student/activities/${f.id}/view`,undefined,cookie,'student')).body).not.toContain('exportOperationId')
  const issued=writes.length
  const recovery=await f.req(base+'/export-recovery',{operationId:unknown.json().operationId,requestId:randomUUID()},f.owner.cookie)
  expect(recovery.json().status).toBe('unknown')
  expect((await f.req(base+'/export',{requestId:randomUUID(),expectedResultRevision:3},f.owner.cookie)).json().code).toBe('EXPORT_UNKNOWN')
  expect(writes).toHaveLength(issued)
 }finally{await f.close()}
},15000)
