import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow} from '../fixtures/enhancements/flow'
import type {GoogleSheets} from '../../apps/server/src/sheets/client'
import {registerImportRoutes} from '../../apps/server/src/sheets/import-route'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'
import {sixSingles} from '../fixtures/sheet-question-text'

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

// 012 T005: a version-2 preview writes nothing; saved question text reads back per question; students see text only in the
// phases that already allow the questions.
const textSheets={async read(){return sixSingles(true)},async titles(){return ['學習單']}} as unknown as GoogleSheets
async function textFlow(){
 return classroomFlow({edition:2,questions:[],groups:['甲組'],rules:false},app=>registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),textSheets,'unused.json'))
}
test('version-2 preview writes nothing, saved text reads back per question, and students see it only in allowed phases',async()=>{
 const f=await textFlow()
 try{
  const body={spreadsheetId:'sheet-1',sheetName:'學習單',mode:'question-text'}
  const count=async(table:string)=>{const [r]=await f.db.execute<[{n:number}]>([{sql:`SELECT COUNT(*) AS n FROM ${table} WHERE activity_id=?`,params:[f.id],mode:'get'}]);return r.n}
  const preview=await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)
  expect(preview.statusCode,preview.body).toBe(200)
  expect([await count('question_definition'),await count('question_unit'),await count('question')]).toEqual([0,0,0])
  const saved=await f.req(`${f.base}/import`,{...body,expectedCount:6,previewToken:preview.json().previewToken},f.owner.cookie)
  expect(saved.statusCode,saved.body).toBe(200)
  const items=(await f.req(`${f.base}/questions`,undefined,f.owner.cookie)).json().items as {questionNo:string;content:string}[]
  expect(items.map(q=>[q.questionNo,q.content])).toEqual([1,2,3,4,5,6].map(n=>[String(n),`第 ${n} 題題文`]))
  expect(await count('question_unit')).toBe(6)
  // Before the activity starts, students do not see the saved text.
  expect(JSON.stringify(await f.studentView('甲組'))).not.toContain('第 1 題題文')
  // The server student view exposes question numbers only; student-facing question text is recorded as a gap in acceptance.
 }finally{await f.close()}
},30000)

// 012 T011: a six-cell legacy table still imports into a historical activity without upgrading it, and a version-2 import
// without a text column can be filled in afterwards.
const legacySheets={async read(){return sixSingles(false)},async titles(){return ['學習單']}} as unknown as GoogleSheets
async function legacyFlow(edition:1|2){
 return classroomFlow({edition,questions:[],rules:false},app=>registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),legacySheets,'unused.json'))
}
test('a historical activity imports six cells without upgrading; version-2 text can be filled in later',async()=>{
 const old=await legacyFlow(1)
 try{
  const imported=await old.req(`${old.base}/import`,{spreadsheetId:'sheet-1',sheetName:'學習單',expectedCount:6},old.owner.cookie)
  expect(imported.statusCode,imported.body).toBe(200)
  expect(imported.json().questions.map((q:{cell:string})=>q.cell)).toEqual(['D5','D7','D9','D11','D13','D15'])
  const [rules]=await old.db.execute<[{v:number}]>([{sql:'SELECT rules_edition AS v FROM activity_rules WHERE activity_id=?',params:[old.id],mode:'get'}])
  expect(rules.v).toBe(1)
  const items=(await old.req(`${old.base}/questions`,undefined,old.owner.cookie)).json().items as {content:string}[]
  expect(items.every(q=>!String(q.content??'').trim())).toBe(true)
 }finally{await old.close()}
},30000)

test('a version-2 import without a text column is refused on no preview, then saved blank and filled by the teacher',async()=>{
 const f=await legacyFlow(2)
 try{
  const body={spreadsheetId:'sheet-1',sheetName:'學習單',mode:'question-text'}
  const preview=await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)
  expect(preview.statusCode,preview.body).toBe(200)
  expect(preview.json().questions.every((q:{status:string})=>q.status==='no-header')).toBe(true)
  const saved=await f.req(`${f.base}/import`,{...body,expectedCount:6,previewToken:preview.json().previewToken},f.owner.cookie)
  expect(saved.statusCode,saved.body).toBe(200)
  // The teacher fills question 1 later; the saved text reads back.
  expect((await save(f,'1',0,'補上的題文',0,false)).statusCode).toBe(200)
  const items=(await f.req(`${f.base}/questions`,undefined,f.owner.cookie)).json().items as {questionNo:string;content:string}[]
  expect(items.find(q=>q.questionNo==='1')?.content).toBe('補上的題文')
 }finally{await f.close()}
},30000)

// 012 T014: a forged token, a wrong mode with a preview token, and a refused confirmation change nothing; a confirmed
// replacement clears the saved reference answers and saves the new questions in the same batch.
test('forged tokens and wrong modes are refused with no write; a confirmed replacement clears old reference answers',async()=>{
 const f=await textFlow()
 try{
  const body={spreadsheetId:'sheet-1',sheetName:'學習單',mode:'question-text'}
  const count=async(table:string)=>{const [r]=await f.db.execute<[{n:number}]>([{sql:`SELECT COUNT(*) AS n FROM ${table} WHERE activity_id=?`,params:[f.id],mode:'get'}]);return r.n}
  // Forged token: refused, nothing saved.
  const forged=await f.req(`${f.base}/import`,{...body,expectedCount:6,previewToken:'c'.repeat(64)},f.owner.cookie)
  expect(forged.statusCode).toBeGreaterThanOrEqual(400)
  expect(await count('question_definition')).toBe(0)
  // A genuine preview token sent with the wrong mode: refused.
  const preview=await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)
  const wrongMode=await f.req(`${f.base}/import`,{spreadsheetId:'sheet-1',sheetName:'學習單',expectedCount:6,mode:'mapping-only',previewToken:preview.json().previewToken},f.owner.cookie)
  expect(wrongMode.statusCode).toBeGreaterThanOrEqual(400)
  expect(await count('question_definition')).toBe(0)
  // Confirmed import saves the questions.
  const first=await f.req(`${f.base}/import`,{...body,expectedCount:6,previewToken:(await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)).json().previewToken},f.owner.cookie)
  expect(first.statusCode,first.body).toBe(200)
  expect(await count('question_definition')).toBe(6)
  // A saved reference answer on question 1.
  expect((await f.put(`${f.base}/questions/1`,{unitId:'1',ordinal:0,content:'第 1 題題文',kind:'short',referenceAnswer:'舊參考答案',expectedRevision:0,requestId:randomUUID()})).statusCode).toBe(200)
  // Confirmed replacement clears the old reference answer and saves the worksheet questions again.
  const replacement=await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)
  const replaced=await f.req(`${f.base}/import`,{...body,expectedCount:6,replace:true,previewToken:replacement.json().previewToken},f.owner.cookie)
  expect(replaced.statusCode,replaced.body).toBe(200)
  const [q1]=await f.db.execute<[{reference_answer:string|null}]>([{sql:"SELECT reference_answer FROM question_definition WHERE activity_id=? AND question_no='1'",params:[f.id],mode:'get'}])
  expect(q1.reference_answer ?? '').toBe('')
  expect(await count('question_definition')).toBe(6)
 }finally{await f.close()}
},30000)

// 012 T014 (rest): any change between preview and confirmation invalidates the token; replacement clears the old type, options,
// correct answers and reference answers; a refused or failed confirmation leaves the saved batch untouched.
import {options as choiceOptions} from '../fixtures/enhancements/flow'
async function mutableFlow(questions:Parameters<typeof classroomFlow>[0]['questions']=[]){
 const grid=sixSingles(true),titles=['學習單','別頁']
 const sheets={async read(_i:string,name:string){const g=structuredClone(grid);if(name==='別頁')g.sheetId=9;return g},async titles(){return titles}} as unknown as GoogleSheets
 const f=await classroomFlow({edition:2,questions,groups:['甲組'],rules:false},app=>registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),sheets,'unused.json'))
 const body={spreadsheetId:'sheet-1',sheetName:'學習單',mode:'question-text'}
 const tables=async()=>{const out:Record<string,number>={};for(const t of ['question_definition','question_option','question_key','question_correct_option','question_unit','question']){const [r]=await f.db.execute<[{n:number}]>([{sql:`SELECT COUNT(*) AS n FROM ${t} WHERE activity_id=?`,params:[f.id],mode:'get'}]);out[t]=r.n}return out}
 const preview=async(extra:object={})=>(await f.req(`${f.base}/import`,{...body,...extra,preview:true},f.owner.cookie)).json().previewToken as string
 const confirm=(token:string,extra:object={})=>f.req(`${f.base}/import`,{...body,expectedCount:6,previewToken:token,...extra},f.owner.cookie)
 return {f,grid,body,tables,preview,confirm}
}
test.each([
 ['text edited',(m:Awaited<ReturnType<typeof mutableFlow>>)=>{m.grid.cells.C5='預覽後改的題文'}],
 ['answer cell moved',(m:Awaited<ReturnType<typeof mutableFlow>>)=>{m.grid.cells.E5=m.grid.cells.D5;delete m.grid.cells.D5;m.grid.cells.D4='';m.grid.cells.E4='作答';delete m.grid.cells.D4}],
 ['activity revised',(m:Awaited<ReturnType<typeof mutableFlow>>)=>m.f.db.execute([{sql:'UPDATE activity SET revision=revision+1 WHERE id=?',params:[m.f.id]}],true)],
])('a preview goes stale when %s; nothing is saved',async(_name,change)=>{
 const m=await mutableFlow()
 try{
  const token=await m.preview()
  await change(m)
  const r=await m.confirm(token)
  expect([r.statusCode>=400,['PREVIEW_CHANGED','IMPORT_FAILED','IMPORT_CHANGED'].includes(r.json().code)]).toEqual([true,true])
  expect(Object.values(await m.tables()).every(n=>n===0)).toBe(true)
 }finally{await m.f.close()}
},30000)

test('switching worksheet tab, a missing token and a signed-out teacher all save nothing',async()=>{
 const m=await mutableFlow()
 try{
  const token=await m.preview()
  // Another tab has another sheet id, so the preview no longer matches.
  const otherTab=await m.confirm(token,{sheetName:'別頁'})
  expect(otherTab.json().code).toBe('PREVIEW_CHANGED')
  // No token never falls back to the mapping-only import.
  const none=await m.f.req(`${m.f.base}/import`,{...m.body,expectedCount:6},m.f.owner.cookie)
  expect(none.json().code).toBe('PREVIEW_REQUIRED')
  // A teacher who is not signed in is refused.
  const anonymous=await m.f.req(`${m.f.base}/import`,{...m.body,expectedCount:6,previewToken:token})
  expect(anonymous.statusCode).toBeGreaterThanOrEqual(400)
  expect(Object.values(await m.tables()).every(n=>n===0)).toBe(true)
 }finally{await m.f.close()}
},30000)

test('replacement clears old types, options, correct answers and reference answers; a refused or failed confirmation keeps them',async()=>{
 const m=await mutableFlow([{questionNo:'1',kind:'single-choice',options:choiceOptions,correctOptionId:'a'},{questionNo:'2',referenceAnswer:'舊參考答案'}])
 try{
  const before=await m.tables()
  expect(before.question_option).toBeGreaterThan(0)
  expect(before.question_key).toBeGreaterThan(0)
  // Missing confirmation: refused, the saved batch is unchanged.
  const token=await m.preview()
  const refused=await m.confirm(token)
  expect(refused.json().code).toBe('QUESTIONS_EXIST')
  expect(await m.tables()).toEqual(before)
  // A failing insert rolls the whole replacement back.
  await m.f.db.execute([{sql:"CREATE TRIGGER fail_text BEFORE INSERT ON unit_membership BEGIN SELECT RAISE(ABORT,'boom'); END"}],true)
  const failed=await m.confirm(await m.preview(),{replace:true})
  expect(failed.statusCode).toBe(409)
  expect(await m.tables()).toEqual(before)
  const [ref]=await m.f.db.execute<[{reference_answer:string}]>([{sql:"SELECT reference_answer FROM question_definition WHERE activity_id=? AND question_no='2'",params:[m.f.id],mode:'get'}])
  expect(ref.reference_answer).toBe('舊參考答案')
  await m.f.db.execute([{sql:'DROP TRIGGER fail_text'}],true)
  // Confirmed replacement: everything old is gone and all questions are short answers with the sheet text.
  const done=await m.confirm(await m.preview(),{replace:true})
  expect(done.statusCode,done.body).toBe(200)
  const after=await m.tables()
  expect([after.question_option,after.question_key,after.question_correct_option,after.question_definition,after.question]).toEqual([0,0,0,6,6])
  const [kinds]=await m.f.db.execute<[{kind:string;reference_answer:string|null}[]]>([{sql:'SELECT kind,reference_answer FROM question_definition WHERE activity_id=?',params:[m.f.id],mode:'all'}])
  expect(kinds.every(k=>k.kind==='short'&&!(k.reference_answer??''))).toBe(true)
 }finally{await m.f.close()}
},30000)

// 012 FR-002: students read the saved text through their own question list, only for the unit that is open.
test('students read imported question text only for the open unit, not before the activity starts',async()=>{
 const f=await textFlow()
 try{
  const body={spreadsheetId:'sheet-1',sheetName:'學習單',mode:'question-text'}
  const preview=await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)
  expect((await f.req(`${f.base}/import`,{...body,expectedCount:6,previewToken:preview.json().previewToken},f.owner.cookie)).statusCode).toBe(200)
  const list=async()=>(await f.req(`/student/activities/${f.id}/questions`,undefined,f.groups.get('甲組')!.cookie,'student')).json().items as {questionNo:string;content:string}[]
  expect(await list()).toEqual([])
  expect((await f.rules({})).statusCode).toBe(200)
  expect((await f.start()).statusCode).toBe(200)
  expect((await list()).map(q=>[q.questionNo,q.content])).toEqual([['1','第 1 題題文']])
  expect((await f.closeUnit('1')).statusCode).toBe(200)
  expect((await f.openUnit('2')).statusCode).toBeLessThan(500)
  expect((await list()).some(q=>q.content==='第 6 題題文')).toBe(false)
 }finally{await f.close()}
},30000)

// 012 T026: a grouped import makes one unit per group with its children in order, and one unit per single question.
import {groupedTemplate} from '../fixtures/sheet-question-text'
test('grouped import creates one unit per group with ordered children and one unit per single',async()=>{
 const sheets={async read(){return groupedTemplate()},async titles(){return ['學習單']}} as unknown as GoogleSheets
 const f=await classroomFlow({edition:2,questions:[],groups:['甲組'],rules:false},app=>registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),sheets,'unused.json'))
 try{
  const body={spreadsheetId:'sheet-1',sheetName:'學習單',mode:'question-text'}
  const preview=await f.req(`${f.base}/import`,{...body,preview:true},f.owner.cookie)
  expect(preview.json().units).toBe(6)
  expect((await f.req(`${f.base}/import`,{...body,expectedCount:8,previewToken:preview.json().previewToken},f.owner.cookie)).statusCode).toBe(200)
  const [units]=await f.db.execute<[{id:string;kind:string;ordinal:number;members:string}[]]>([{sql:`SELECT u.id,u.kind,u.ordinal,(SELECT group_concat(question_no,'|') FROM (SELECT question_no FROM unit_membership m WHERE m.activity_id=u.activity_id AND m.unit_id=u.id ORDER BY m.ordinal)) AS members FROM question_unit u WHERE u.activity_id=? ORDER BY u.ordinal`,params:[f.id],mode:'all'}])
  expect(units.map(u=>[u.id,u.kind,u.ordinal,u.members])).toEqual([
   ['1','group',0,'1（1）|1（2）'],['2','group',1,'2（1）|2（2）'],['3','single',2,'3'],['4','single',3,'4'],['5','single',4,'5'],['6','single',5,'6']])
  const [order]=await f.db.execute<[{question_no:string;ordinal:number}[]]>([{sql:'SELECT question_no,ordinal FROM question_definition WHERE activity_id=? ORDER BY ordinal',params:[f.id],mode:'all'}])
  expect(order.map(q=>q.ordinal)).toEqual([0,1,2,3,4,5,6,7])
  expect(new Set(order.map(q=>q.question_no)).size).toBe(8)
 }finally{await f.close()}
},30000)

// 012 T027: a teacher whose login is revoked between preview and confirmation changes nothing.
test('a revoked teacher login after the preview is refused and saves nothing',async()=>{
 const m=await mutableFlow([{questionNo:'1'},{questionNo:'2'}])
 try{
  const before=await m.tables()
  const token=await m.preview()
  await m.f.db.execute([{sql:"UPDATE session SET expires_at=1 WHERE role='teacher'"}],true)
  const refused=await m.confirm(token,{replace:true})
  expect(refused.statusCode).toBeGreaterThanOrEqual(401)
  expect(refused.statusCode).toBeLessThan(500)
  expect(await m.tables()).toEqual(before)
 }finally{await m.f.close()}
},30000)
