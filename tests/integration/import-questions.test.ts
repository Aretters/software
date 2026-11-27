import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow} from '../fixtures/enhancements/flow'
import type {GoogleSheets} from '../../apps/server/src/sheets/client'
import {registerImportRoutes} from '../../apps/server/src/sheets/import-route'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'

// Two demo-day bugs: importing into an activity that already had saved questions failed with a misleading
// "活動已變更", and filling imported questions in order 1, 2 gave both questions position 0.

const worksheet={async read(){return {sheetId:7,cells:{B4:'題號',G4:'作答',B5:1,B7:2,B9:3},merges:[]}},async titles(){return ['學習單']}} as unknown as GoogleSheets

async function flow(questions:{questionNo:string}[]){
 return classroomFlow({edition:2,questions,rules:false},app=>registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),worksheet,'unused.json'))
}
const save=(f:Awaited<ReturnType<typeof flow>>,questionNo:string,ordinal:number,content:string,revision:number,create:boolean)=>
 create?f.req(`${f.base}/questions`,{questionNo,unitId:questionNo,ordinal,content,kind:'short',referenceAnswer:'',expectedRevision:revision,requestId:randomUUID()},f.owner.cookie)
  :f.put(`${f.base}/questions/${encodeURIComponent(questionNo)}`,{unitId:questionNo,ordinal,content,kind:'short',referenceAnswer:'',expectedRevision:revision,requestId:randomUUID()})

test('importing over saved questions asks first, then replaces them; the preview warns',async()=>{
 const f=await flow([{questionNo:'1'},{questionNo:'2'}])
 try{
  const body={spreadsheetId:'sheet-1',sheetName:'學習單',expectedCount:3}
  const preview=await f.req(`${f.base}/import`,{spreadsheetId:'sheet-1',sheetName:'學習單',preview:true},f.owner.cookie)
  expect(preview.json()).toMatchObject({count:3,existingQuestions:2})
  const refused=await f.req(`${f.base}/import`,body,f.owner.cookie)
  expect([refused.statusCode,refused.json().code]).toEqual([409,'QUESTIONS_EXIST'])
  expect(refused.json().message).toContain('已有 2 題')
  const replaced=await f.req(`${f.base}/import`,{...body,replace:true},f.owner.cookie)
  expect(replaced.statusCode).toBe(200)
  expect(replaced.json().questions.map((q:{cell:string})=>q.cell)).toEqual(['G5','G7','G9'])
  const [left]=await f.db.execute<[{n:number}]>([{sql:'SELECT (SELECT COUNT(*) FROM question_definition WHERE activity_id=?)+(SELECT COUNT(*) FROM question_unit WHERE activity_id=?) AS n',params:[f.id,f.id],mode:'get'}])
  expect(left.n).toBe(0)
 }finally{await f.close()}
},30000)

test('imported questions keep worksheet order whatever order they are filled in, and the activity starts',async()=>{
 const f=await flow([])
 try{
  expect((await f.req(`${f.base}/import`,{spreadsheetId:'sheet-1',sheetName:'學習單',expectedCount:3},f.owner.cookie)).statusCode).toBe(200)
  const revision=async()=>(await f.db.execute<[{r:number}]>([{sql:'SELECT revision AS r FROM activity WHERE id=?',params:[f.id],mode:'get'}]))[0].r
  // The old client guessed positions from the button row: Q1 first (0), then Q2 at the head of the reordered row (0 again).
  expect((await save(f,'1',0,'第一題',await revision(),true)).statusCode).toBe(201)
  expect((await save(f,'3',2,'第三題',await revision(),true)).statusCode).toBe(201)
  expect((await save(f,'2',0,'第二題',await revision(),true)).statusCode).toBe(201)
  const [order]=await f.db.execute<[{question_no:string;ordinal:number}[]]>([{sql:'SELECT question_no,ordinal FROM question_definition WHERE activity_id=? ORDER BY ordinal',params:[f.id],mode:'all'}])
  expect(order).toEqual([{question_no:'1',ordinal:0},{question_no:'2',ordinal:1},{question_no:'3',ordinal:2}])
  // Editing keeps the position; quick create appends after the imported questions.
  expect((await save(f,'2',0,'第二題（修訂）',0,false)).statusCode).toBe(200)
  expect((await f.req(`${f.base}/questions/bulk`,{count:4,expectedRevision:await revision(),requestId:randomUUID()},f.owner.cookie)).statusCode).toBeLessThan(300)
  const [after]=await f.db.execute<[{question_no:string;ordinal:number}[]]>([{sql:'SELECT question_no,ordinal FROM question_definition WHERE activity_id=? ORDER BY ordinal',params:[f.id],mode:'all'}])
  expect(after.map(q=>[q.question_no,q.ordinal])).toEqual([['1',0],['2',1],['3',2],['4',3]])
  expect((await f.teacherView()).questions).toEqual(['1','2','3','4'])
  expect((await f.rules({})).statusCode).toBe(200)
  expect((await f.start()).statusCode).toBe(200)
 }finally{await f.close()}
},30000)
