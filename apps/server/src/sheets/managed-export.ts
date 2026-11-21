import type {GoogleSheets} from './client.ts';
import {SheetsRequestError} from './client.ts';
import {cellAddress,parseGuidedNotes,type Grid} from './import.ts';
import type {ExportPlan} from './export-state.ts';
type State=(kind:string,extra?:Record<string,unknown>)=>Promise<unknown>;
export function verifyLayout(plan:ExportPlan,grid:Grid){
 const cells={...grid.cells};for(const c of plan.cells)cells[cellAddress(c.row,c.col)]=c.baseline;
 if(grid.sheetId!==plan.sheetId||parseGuidedNotes({...grid,cells},plan.cells.length).fingerprint!==plan.fingerprint)throw new SheetsRequestError(409,'原表版面已變更，請停止寫回並檢查');
}
export async function managedExport(client:Pick<GoogleSheets,'read'|'write'|'clear'>,plan:ExportPlan,state:State){
 let issued=false,lost=false;
 const lease=setInterval(()=>{void state('export-renew').catch(()=>{lost=true})},15000);
 try{
 const before=await client.read(plan.spreadsheetId,plan.sheetTitle);verifyLayout(plan,before);
 for(const c of plan.cells){const value=before.cells[cellAddress(c.row,c.col)]??null;if(value!==c.baseline&&value!==c.previous)throw new SheetsRequestError(409,'答案格已被修改，請停止寫回並檢查');}
 await state('export-before',{values:plan.cells.map(c=>({questionNo:c.questionNo,value:before.cells[cellAddress(c.row,c.col)]??null}))});
 for(const c of plan.cells){const cell=cellAddress(c.row,c.col);if((before.cells[cell]??null)===c.expected)continue;if(lost)throw Error('lease lost');
 await state('export-issued');issued=true;
 if(c.expected===null)await client.clear(plan.spreadsheetId,plan.sheetTitle,cell);else await client.write(plan.spreadsheetId,plan.sheetTitle,[{cell,value:c.expected}]);
 await state('export-terminal');
 }
 const after=await client.read(plan.spreadsheetId,plan.sheetTitle);verifyLayout(plan,after);if(!plan.cells.every(c=>(after.cells[cellAddress(c.row,c.col)]??null)===c.expected))throw Error('readback mismatch');
 await state('export-finish',{status:'success'});return {status:'success',operationId:plan.operationId};
 }catch(error){
 if(issued||lost){await state('export-unknown').catch(()=>{});return {status:'unknown',operationId:plan.operationId}}
 await state('export-finish',{status:'failed'}).catch(()=>{});throw error;
 }finally{clearInterval(lease)}
}
