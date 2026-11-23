import {test,expect} from 'vitest'
import {bonusApp} from '../fixtures/bonus/app'
import {registerExportRoute} from '../../apps/server/src/sheets/export-route'
import {SheetsRequestError,type GoogleSheets} from '../../apps/server/src/sheets/client'
import {parseGuidedNotes,type Grid} from '../../apps/server/src/sheets/import'

test('legacy pre-mutation authorization failure releases claim, but lost mutation response remains unknown despite matching readback',async()=>{
 const grid:Grid={sheetId:1,cells:{B2:'題號',G2:'作答',B5:1,G5:'（1）',G6:'（2）'},merges:['G2:H2','B5:B6']}
 let deny=true,writes=0
 const fake={read:async()=>{if(deny)throw new SheetsRequestError(401,'請重新授權');return structuredClone(grid)},write:async(_id:string,_title:string,rows:{cell:string;value:string}[])=>{writes++;for(const row of rows)grid.cells[row.cell]=row.value;throw Error('lost response')}} as unknown as GoogleSheets
 const f=await bonusApp(f=>registerExportRoute(f.entries.teacher,f.db,fake)),base=`/teacher/activities/${f.id}`
 try{
  const parsed=parseGuidedNotes(grid,2)
  await f.db.execute([{sql:"UPDATE activity SET bonus_profile='base',spreadsheet_id='legacy-sheet',sheet_id=1,sheet_title='測試',import_fingerprint=? WHERE id=?",params:[parsed.fingerprint,f.id]},...parsed.questions.map(q=>({sql:'UPDATE question SET sheet_id=1,target_row=?,target_col=?,baseline_cell=? WHERE activity_id=? AND question_no=?',params:[q.row,q.col,JSON.stringify(q.baseline),f.id,q.questionNo]})),{sql:"UPDATE activity SET phase='answer' WHERE id=?",params:[f.id]},{sql:"INSERT INTO submission(activity_id,group_id,question_no,answer_text,received_at,receipt_seq,wager) SELECT ?,id,'1（1）','原答案',1,1,0 FROM activity_group WHERE activity_id=? LIMIT 1",params:[f.id,f.id]},{sql:"UPDATE activity SET phase='results' WHERE id=?",params:[f.id]}],true)
  expect((await f.req(base+'/export',{},f.owner.cookie)).statusCode).toBe(401)
  const [failed]=await f.db.execute([{sql:'SELECT status FROM export_attempt WHERE activity_id=?',params:[f.id],mode:'all'}]);expect(failed).toEqual([{status:'failed'}]);expect(writes).toBe(0)
  deny=false
  const unknown=await f.req(base+'/export',{},f.owner.cookie);expect(unknown.statusCode).toBe(200);expect(unknown.json().status).toBe('unknown');expect(writes).toBe(1)
  const blocked=await f.req(base+'/export',{},f.owner.cookie);expect(blocked.statusCode).toBe(409);expect(blocked.json().code).toBe('DESTINATION_IN_USE');expect(writes).toBe(1)
 }finally{await f.close()}
})
