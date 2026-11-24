import type {ClassroomDatabase} from '../db/writer.ts'
import {SheetsRequestError,type GoogleSheets} from './client.ts'
import {cellAddress,parseGuidedNotes,type Grid} from './import.ts'
import type {DisplayPlan} from './display-plan.ts'

export type DisplayClient=Pick<GoogleSheets,'read'|'write'|'clear'>
type Layout={sheetId:number;fingerprint:string;layout:{row:number;col:number;baseline:string|number|boolean|null}[]}

/** Same layout fingerprint as import, with every mapped answer cell reset to its baseline; formula targets are never overwritten. */
export function verifyDisplayLayout(plan:Layout,grid:Grid){
 const cells={...grid.cells}
 for(const c of plan.layout){const address=cellAddress(c.row,c.col);if(grid.formulaCells?.includes(address))throw new SheetsRequestError(409,'答案格含公式，不能用於即時展示');if(c.baseline===null)delete cells[address];else cells[address]=c.baseline}
 if(grid.sheetId!==plan.sheetId||parseGuidedNotes({...grid,cells},plan.layout.length).fingerprint!==plan.fingerprint)throw new SheetsRequestError(409,'原表版面已變更，展示暫停並保留查核')
}

/** One external display operation at a time, outside the writer and the receive FIFO. */
export class DisplayWorker {
 private readonly db:ClassroomDatabase
 private readonly clientFor:(teacherId:string)=>DisplayClient
 private readonly clock:()=>number
 private readonly intervalMs:number
 private readonly renewMs:number
 private timer?:ReturnType<typeof setInterval>
 private active?:Promise<boolean>

 constructor(db:ClassroomDatabase,clientFor:(teacherId:string)=>DisplayClient,clock:()=>number=Date.now,intervalMs=250,renewMs=15_000){
  this.db=db;this.clientFor=clientFor;this.clock=clock;this.intervalMs=intervalMs;this.renewMs=renewMs
 }

 /** Runs at most one plan; concurrent callers share the in-flight step. */
 sweep():Promise<boolean>{
  if(this.active)return this.active.then(()=>false)
  this.active=this.step().finally(()=>{this.active=undefined})
  return this.active
 }

 /** Drains all ready work (tests and shutdown); never waits for backoff timers. */
 async drain(limit=20){let ran=0;while(ran<limit&&await this.sweep())ran++;return ran}

 private async step(){
  const plan=await this.db.operation<DisplayPlan|null>('display-worker',{kind:'claim',now:this.clock()})
  if(!plan)return false
  await this.run(plan)
  return true
 }

 private async run(plan:DisplayPlan){
  const state=(kind:string,extra:Record<string,unknown>={})=>this.db.operation('display-worker',{kind,operationId:plan.operationId,fence:plan.fence,now:this.clock(),...extra})
  let issued=false,lost=false,rejected=false
  const lease=setInterval(()=>{void state('renew').catch(()=>{lost=true})},this.renewMs)
  try{
   const client=this.clientFor(plan.ownerTeacherId)
   const before=await client.read(plan.spreadsheetId,plan.sheetTitle)
   verifyDisplayLayout(plan,before)
   const writes:{cell:string;value:string|number|boolean}[]=[],clears:string[]=[]
   for(const item of plan.items){
    const cell=cellAddress(item.row,item.col),value=before.cells[cell]??null
    if(value===item.expected)continue
    if(value!==item.before&&value!==item.baseline)throw new SheetsRequestError(409,'答案格已被他人修改，展示暫停並保留查核')
    if(item.expected===null)clears.push(cell);else writes.push({cell,value:item.expected})
   }
   if(writes.length||clears.length){
    if(lost)throw Error('lease lost')
    await state('issued');issued=true
    try{
     if(writes.length)await client.write(plan.spreadsheetId,plan.sheetTitle,writes)
     for(const cell of clears)await client.clear(plan.spreadsheetId,plan.sheetTitle,cell)
    }catch(error){
     // 4xx is a definite refusal: Google applied nothing, so record terminal evidence instead of an unknown write.
     if(error instanceof SheetsRequestError&&[400,401,403,404].includes(error.status)){await state('terminal');rejected=true}
     throw error
    }
    await state('terminal')
   }
   const after=await client.read(plan.spreadsheetId,plan.sheetTitle)
   verifyDisplayLayout(plan,after)
   const verified=Object.fromEntries(plan.items.map(i=>[i.questionNo,after.cells[cellAddress(i.row,i.col)]??null]))
   if(!plan.items.every(i=>verified[i.questionNo]===i.expected))throw Error('readback mismatch')
   await state('finish',{status:'success',verified})
  }catch(error){
   const status=(issued&&!rejected)||lost?'unknown':error instanceof SheetsRequestError?([401,403].includes(error.status)?'auth':[400,404,409].includes(error.status)?'conflict':'failed'):'failed'
   await state('finish',{status,rejected}).catch(()=>{})
  }finally{clearInterval(lease)}
 }

 start(){if(!this.timer)this.timer=setInterval(()=>{void this.sweep().catch(()=>{})},this.intervalMs)}
 async stop(){if(this.timer)clearInterval(this.timer);this.timer=undefined;await this.active?.catch(()=>{})}
}
