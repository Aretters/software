import {expect,test} from 'vitest'
import {parseGuidedNotes,readQuestionText} from '../../apps/server/src/sheets/import'
import {textGrid} from '../fixtures/sheet-question-text'

test.each([false,true])('reads literal text without changing answer positions, grouped=%s',grouped=>{
 const grid=textGrid(grouped), parsed=parseGuidedNotes(grid,grouped?2:1)
 expect(parsed.questions.map(q=>q.cell)).toEqual(grouped?['E2','E3']:['D2'])
 expect(readQuestionText(grid,parsed.questions).map(q=>q.content)).toEqual(parsed.questions.map(()=>'題文第一行\n第二行'))
 grid.cells.C1='題文'
 expect(readQuestionText(grid,parsed.questions).every(q=>q.status==='ambiguous'&&q.content===null)).toBe(true)
})

import {classroomHttp} from '../fixtures/enhancements/http'
import {registerImportRoutes} from '../../apps/server/src/sheets/import-route'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'
import type {GoogleSheets} from '../../apps/server/src/sheets/client'

test.each([false,true])('confirms current preview and saves definitions atomically, grouped=%s',async grouped=>{
 const grid=textGrid(grouped)
 const sheets={read:async()=>grid} as unknown as GoogleSheets
 const f=await classroomHttp(app=>registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),sheets,'unused'),{rulesEdition:2})
 try{
  const base='/teacher/activities/'+f.id
  const send=(input:object)=>f.req(base+'/import',{spreadsheetId:'fixture',sheetName:'學習單',expectedCount:grouped?2:1,mode:'question-text',...input},f.owner.cookie)
  expect((await send({})).json().code).toBe('PREVIEW_REQUIRED')
  const preview=await send({preview:true})
  expect(preview.statusCode,preview.body).toBe(200)
  const token=preview.json().previewToken
  grid.cells.B2='新版題文'
  expect((await send({previewToken:token})).json().code).toBe('PREVIEW_CHANGED')
  const fresh=(await send({preview:true})).json().previewToken
  const result=await send({previewToken:fresh})
  expect(result.statusCode,result.body).toBe(200)
  expect(result.json().questions.map((q:{cell:string})=>q.cell)).toEqual(grouped?['E2','E3']:['D2'])
  const saved=await f.req(base+'/questions',undefined,f.owner.cookie)
  expect(saved.json().items.map((q:{content:string})=>q.content)).toEqual(grouped?['新版題文','新版題文']:['新版題文'])
  const replacement=(await send({preview:true})).json().previewToken
  expect((await send({previewToken:replacement})).json().code).toBe('QUESTIONS_EXIST')
  expect((await send({previewToken:replacement,replace:true})).statusCode).toBe(200)
 }finally{await f.close()}
})

test('missing, formula and oversized text leave the original mapping available',()=>{
 const grid=textGrid()
 const mapping=parseGuidedNotes(grid,1)
 grid.formulaCells=['B2']
 expect(readQuestionText(grid,mapping.questions)[0]).toMatchObject({status:'unsupported',content:null})
 grid.formulaCells=[]
 grid.cells.B2='字'.repeat(2001)
 expect(readQuestionText(grid,mapping.questions)[0]).toMatchObject({status:'too-long',content:null})
 delete grid.cells.B1
 expect(readQuestionText(grid,mapping.questions)[0]).toMatchObject({status:'no-header',content:null})
 expect(parseGuidedNotes(grid,1).fingerprint).toBe(mapping.fingerprint)
})

test('keeps a separate shared heading and distinct children on their original targets',()=>{
 const grid=textGrid(true)
 grid.merges=grid.merges.filter(range=>range!=='B2:B3')
 grid.merges.push('C2:C3')
 Object.assign(grid.cells,{C1:'共用題幹',C2:'閱讀材料',B2:'第一小題',B3:'第二小題'})
 const {questions}=parseGuidedNotes(grid,2)
 expect(questions.map(q=>q.cell)).toEqual(['E2','E3'])
 expect(readQuestionText(grid,questions).map(q=>q.content)).toEqual(['閱讀材料\n第一小題','閱讀材料\n第二小題'])
})

test('six marked single questions retain order and every answer cell',()=>{
 const grid={sheetId:1,merges:[],cells:{A1:'題號',B1:'題文',C1:'答案'} as Record<string,string|number>}
 for(let n=1;n<=6;n++){
  grid.cells['A'+(n+1)]=n
  grid.cells['B'+(n+1)]='題文'+n
  grid.cells['C'+(n+1)]='{{Q:'+n+'}}'
 }
 const {questions,fingerprint}=parseGuidedNotes(grid,6)
 expect(questions.map(q=>q.cell)).toEqual(['C2','C3','C4','C5','C6','C7'])
 expect(readQuestionText(grid,questions).map(q=>q.content)).toEqual(Array.from({length:6},(_,i)=>'題文'+(i+1)))
 grid.cells.B2='更新內容'
 expect(parseGuidedNotes(grid,6).fingerprint).toBe(fingerprint)
})
