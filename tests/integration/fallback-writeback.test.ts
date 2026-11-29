import {test,expect} from 'vitest';import {randomUUID} from 'node:crypto';import {bonusBaseline} from '../fixtures/bonus/scenarios';import {applyMigrations} from '../../apps/server/src/db/migrations';import {exportState,recoverExports,type ExportPlan} from '../../apps/server/src/sheets/export-state';
function setup(){const db=bonusBaseline();applyMigrations(db);db.exec("UPDATE activity SET bonus_profile='extended',spreadsheet_id='test-sheet',sheet_id=0,sheet_title='測試表'; UPDATE activity SET phase='results';");return db}
test('lease CAS prevents late callbacks from releasing new lock, while expiry and restart keep unknown barrier',()=>{const db=setup();try{const requestId=randomUUID(),d={id:'a',teacherId:'t',requestId,expectedResultRevision:0,time:100};const p=exportState(db,'export-claim',d) as ExportPlan;expect(exportState(db,'export-claim',d)).toMatchObject({replayed:true});expect(()=>exportState(db,'export-claim',{...d,requestId:randomUUID()})).toThrow(/EXPORT_IN_PROGRESS/);exportState(db,'export-issued',{...d,operationId:p.operationId,fence:p.fence});recoverExports(db);expect(exportState(db,'export-status',d)).toMatchObject({status:'unknown'});expect(()=>exportState(db,'export-claim',{...d,requestId:randomUUID(),time:999999})).toThrow(/EXPORT_UNKNOWN/);expect(()=>exportState(db,'export-finish',{...d,operationId:p.operationId,fence:p.fence+1,status:'success'})).toThrow(/STALE/);expect(exportState(db,'export-recovery-data',{...d,operationId:p.operationId,fence:p.fence})).toMatchObject({terminal:false})}finally{db.close()}});
test('failure before mutation safely releases lease; replays retain original attempt and version conflicts reject',()=>{const db=setup();try{const d={id:'a',teacherId:'t',requestId:randomUUID(),expectedResultRevision:0,time:100};const p=exportState(db,'export-claim',d) as ExportPlan;exportState(db,'export-finish',{...d,operationId:p.operationId,fence:p.fence,status:'failed'});const next=exportState(db,'export-claim',{...d,requestId:randomUUID()}) as ExportPlan;expect(next.fence).toBe(p.fence+1);expect(()=>exportState(db,'export-finish',{...d,operationId:p.operationId,fence:p.fence,status:'success'})).toThrow(/STALE/);expect(()=>exportState(db,'export-claim',{...d,expectedResultRevision:3})).toThrow(/IDEMPOTENCY_CONFLICT/)}finally{db.close()}});

// 012 T018: question text is not part of the layout fingerprint; read-back protection and the failure lock still apply.
import {exportAnswers,type ExportSource} from '../../apps/server/src/sheets/export';
import {parseGuidedNotes,readQuestionText} from '../../apps/server/src/sheets/import';
import {SheetsRequestError,type GoogleSheets} from '../../apps/server/src/sheets/client';
import {sixSingles} from '../fixtures/sheet-question-text';
function textSource(){const grid=sixSingles(true),parsed=parseGuidedNotes(grid,6),writes:string[]=[];const client=(opts:{failWrite?:boolean}={})=>({read:async()=>structuredClone(grid),write:async(_i:string,_t:string,rows:{cell:string;value:string|number|boolean}[])=>{if(opts.failWrite)throw new SheetsRequestError(403,'denied');for(const r of rows){writes.push(r.cell);grid.cells[r.cell]=r.value}}}) as unknown as Pick<GoogleSheets,'read'|'write'>;const source:ExportSource={spreadsheetId:'s',sheetTitle:'t',sheetId:grid.sheetId,fingerprint:parsed.fingerprint,questions:parsed.questions.map((q,i)=>({cell:q.cell,baseline:q.baseline,answer:i===0?'正式答案':null}))};return {grid,parsed,writes,client,source}}
test('text-bearing import: edited question text does not block, and only the answer cell is written',async()=>{
 const t=textSource();t.grid.cells.C5='老師改過的題文'
 expect(readQuestionText(t.grid,t.parsed.questions)[0].content).toBe('老師改過的題文')
 expect(await exportAnswers(t.client(),t.source)).toBe('success')
 expect(t.writes).toEqual(['D5'])
 expect(t.grid.cells.C5).toBe('老師改過的題文')
})
test('text-bearing import: a changed answer cell or layout is refused before any write',async()=>{
 const changed=textSource();changed.grid.cells.D5='別人填的'
 await expect(exportAnswers(changed.client(),changed.source)).rejects.toThrow(/答案格內容與匯入時不一致/)
 expect(changed.writes).toEqual([])
 const moved=textSource();moved.grid.cells.B7=9
 await expect(exportAnswers(moved.client(),moved.source)).rejects.toThrow(/版面不一致/)
 expect(moved.writes).toEqual([])
})
test('text-bearing import: a rejected write stays a failure and leaves every cell as imported',async()=>{
 const t=textSource(),before=structuredClone(t.grid.cells)
 await expect(exportAnswers(t.client({failWrite:true}),t.source)).rejects.toThrow('denied')
 expect(t.grid.cells).toEqual(before)
})
