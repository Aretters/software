import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {productRevision,scenarioIds,type UITrace,type Counts} from '../fixtures/ui-alignment-trace.ts'
const countKeys=['view','panel','course','other','writes'] as const
export function validateTrace(value:unknown,revision:string):asserts value is UITrace{
 const fail=()=>{throw Error('010切頁證據缺漏、未通過或來源版本不符，請先重跑完整切頁測試')}
 if(!value||typeof value!=='object')return fail()
 const trace=value as UITrace
 if(trace.schemaVersion!==1||trace.feature!=='010'||trace.fixtureId!=='ui010-v1'||trace.appRevision!==revision||trace.passed!==true||!Array.isArray(trace.scenarios)||trace.scenarios.length!==8)return fail()
 if(new Set(trace.scenarios.map(s=>s.id)).size!==8)return fail()
 const validCounts=(c:Counts)=>c&&countKeys.every(k=>Number.isInteger(c[k])&&c[k]>=0)&&c.writes===0&&c.panel===0
 for(const scenario of trace.scenarios){
  if(!scenarioIds.includes(scenario.id as typeof scenarioIds[number])||scenario.passed!==true||scenario.etagPreserved!==true||!Number.isInteger(scenario.maxViewInFlight)||scenario.maxViewInFlight<0||scenario.maxViewInFlight>1||!validCounts(scenario.B)||!validCounts(scenario.N)||countKeys.some(k=>scenario.B[k]!==scenario.N[k]))return fail()
 }
}
export async function readUITrace(path:string){
 const content=await readFile(path,'utf8'),trace:unknown=JSON.parse(content),revision=await productRevision()
 validateTrace(trace,revision)
 return {feature:'010',appRevision:revision,traceHash:createHash('sha256').update(content).digest('hex'),scenarios:trace.scenarios.length}
}
