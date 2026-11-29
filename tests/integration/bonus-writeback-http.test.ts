import {test,expect} from 'vitest';import {randomUUID} from 'node:crypto';import {bonusApp} from '../fixtures/bonus/app';import {registerExportRoute} from '../../apps/server/src/sheets/export-route';import {parseGuidedNotes,type Grid} from '../../apps/server/src/sheets/import';import type {GoogleSheets} from '../../apps/server/src/sheets/client';
test('teacher judging drives versioned CSV and explicit export; rejudging restores invalid own winner only',async()=>{const grid:Grid={sheetId:1,cells:{B2:'題號',G2:'作答',B5:1,G5:'（1）',G6:'（2）',Z1:'保留非目標'},merges:['G2:H2','B5:B6']};let writes=0,clears=0;const fake={read:async()=>structuredClone(grid),write:async(_id:string,_title:string,rows:{cell:string;value:string|number|boolean}[])=>{writes++;for(const r of rows)grid.cells[r.cell]=r.value},clear:async(_id:string,_title:string,cell:string)=>{clears++;delete grid.cells[cell]}} as unknown as GoogleSheets;const a=await bonusApp(app=>registerExportRoute(app.entries.teacher,app.db,fake));try{const parsed=parseGuidedNotes(grid,2);await a.db.execute([{sql:'UPDATE activity SET spreadsheet_id=?,sheet_id=1,sheet_title=?,import_fingerprint=? WHERE id=?',params:['fake','測試',parsed.fingerprint,a.id]},...parsed.questions.map(q=>({sql:'UPDATE question SET sheet_id=1,target_row=?,target_col=?,baseline_cell=? WHERE activity_id=? AND question_no=?',params:[q.row,q.col,JSON.stringify(q.baseline),a.id,q.questionNo]}))],true);await a.start();for(const [i,cookie] of a.students.entries())expect((await a.req(`/student/activities/${a.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:a.answers.map(q=>({...q,answerText:i?'遞補測試':'原首收答案'}))},cookie,'student')).statusCode).toBe(200);await a.req(`/teacher/activities/${a.id}/units/close`,{unitId:'1',requestId:randomUUID(),expectedRevision:1},a.owner.cookie);const view=(await a.req(`/teacher/activities/${a.id}/view`,undefined,a.owner.cookie)).json();const judge=async(index:number,status:string,expectedRevision:number)=>{const host='127.0.0.1:4173';return a.entries.teacher.inject({method:'PUT',url:`/teacher/activities/${a.id}/judgments`,headers:{host,origin:'http://'+host,cookie:a.owner.cookie},payload:{groupId:view.groups.find((g:{name:string})=>g.name===['甲','乙'][index]).id,questionNo:'1（1）',status,expectedRevision,requestId:randomUUID()}})};expect((await judge(0,'incorrect',0)).statusCode).toBe(200);expect((await judge(1,'correct',0)).statusCode).toBe(200);await a.req(`/teacher/activities/${a.id}/end`,{},a.owner.cookie);expect(writes).toBe(0);const exportNow=async(rev:number)=>a.req(`/teacher/activities/${a.id}/export`,{expectedResultRevision:rev,requestId:randomUUID()},a.owner.cookie);expect((await exportNow(2)).json().status).toBe('success');expect(grid.cells.H5).toBe('遞補測試');expect(grid.cells.H6).toBeUndefined();expect((await a.req(`/teacher/activities/${a.id}/results.csv`,undefined,a.owner.cookie)).body).toContain('遞補測試');expect((await judge(0,'correct',1)).statusCode).toBe(200);expect(grid.cells.H5).toBe('遞補測試');expect((await exportNow(3)).json().status).toBe('success');expect(grid.cells.H5).toBe('原首收答案');expect((await judge(0,'pending',2)).statusCode).toBe(200);expect((await exportNow(4)).json().status).toBe('success');expect(grid.cells.H5).toBeUndefined();expect(clears).toBe(1);expect(grid.cells.Z1).toBe('保留非目標');}finally{await a.close()}});

// 012 T018: an activity imported with question text still writes official answers only to the original answer cells.
// Imported (edition 2) activities use the automatic after-close writer, so the manual export is refused and the worker writes.
import {afterEach} from 'vitest'
import {classroomFlow,short} from '../fixtures/enhancements/flow'
import {registerImportRoutes} from '../../apps/server/src/sheets/import-route'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'
import {DisplayWorker} from '../../apps/server/src/sheets/display-worker'
import {setDisplayAuthorization} from '../../apps/server/src/sheets/display-authorization'
import {sixSingles} from '../fixtures/sheet-question-text'
afterEach(()=>setDisplayAuthorization(()=>false))
test('imported question text: preview and import write nothing, the writer touches only the original answer cell',async()=>{
 const grid=sixSingles(true);grid.cells.Z1='保留非目標'
 const original=structuredClone(grid.cells);const written:string[]=[];let writes=0
 const fake={read:async()=>structuredClone(grid),titles:async()=>['學習單'],write:async(_i:string,_t:string,rows:{cell:string;value:string|number|boolean}[])=>{writes++;for(const r of rows){written.push(r.cell);grid.cells[r.cell]=r.value}},clear:async(_i:string,_t:string,cell:string)=>{writes++;written.push(cell);delete grid.cells[cell]}} as unknown as GoogleSheets
 setDisplayAuthorization(()=>true)
 const f=await classroomFlow({edition:2,questions:[],groups:['甲組'],rules:false},app=>{registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),fake,'unused.json');registerExportRoute(app.entries.teacher,app.db,fake)})
 try{
  const body={spreadsheetId:'sheet-1',sheetName:'學習單',mode:'question-text'}
  const preview=await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)
  expect(preview.statusCode,preview.body).toBe(200)
  expect((await f.req(`${f.base}/import`,{...body,expectedCount:6,previewToken:preview.json().previewToken},f.owner.cookie)).statusCode).toBe(200)
  expect([writes,grid.cells]).toEqual([0,original])
  const [saved]=await f.db.execute<[{content:string}[]]>([{sql:"SELECT content FROM question_definition WHERE activity_id=? AND question_no='1'",params:[f.id],mode:'all'}])
  expect(saved[0].content).toBe('第 1 題題文')
  expect((await f.rules({})).statusCode).toBe(200)
  await f.db.execute([{sql:'UPDATE activity_rules SET live_sheet_enabled=1,sync_after_close=1 WHERE activity_id=?',params:[f.id]},{sql:"INSERT INTO sheet_destination_reservation VALUES ('sheet-1',7,?,1,?,NULL)",params:[f.id,Date.now()]}],true)
  const worker=new DisplayWorker(f.db,()=>fake,()=>Date.now()+60_000)
  expect((await f.start()).statusCode).toBe(200)
  await worker.drain()
  expect([writes,grid.cells]).toEqual([0,original])
  expect((await f.submit('甲組','1',[short('1','正式答案')])).statusCode).toBe(200)
  await worker.drain()
  expect(writes).toBe(0)
  expect((await f.closeUnit('1')).statusCode).toBe(200)
  await worker.drain()
  // Only the original answer cell changed; question text, labels and unrelated cells are untouched.
  expect(new Set(written)).toEqual(new Set(['D5']))
  expect(grid.cells.D5).toContain('正式答案')
  expect({...grid.cells,D5:original.D5}).toEqual(original)
  // The manual export is a second writer for the same cells and stays refused.
  const [r]=await f.db.execute<[{v:number}]>([{sql:'SELECT result_revision AS v FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect((await f.req(`${f.base}/export`,{expectedResultRevision:r.v,requestId:randomUUID()},f.owner.cookie)).json().code).toBe('AUTO_SYNC')
  expect(new Set(written)).toEqual(new Set(['D5']))
 }finally{await f.close()}
},30000)
