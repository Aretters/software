import {test,expect} from 'vitest'
import {validateTrace} from './ui-trace'
import {scenarioIds} from '../fixtures/ui-alignment-trace'
const trace=()=>({schemaVersion:1,feature:'010',fixtureId:'ui010-v1',appRevision:'revision',passed:true,scenarios:scenarioIds.map(id=>({id,B:{view:60,panel:0,course:0,other:10,writes:0},N:{view:60,panel:0,course:0,other:10,writes:0},maxViewInFlight:1,etagPreserved:true,passed:true}))})
test('accepts complete equal traces; refuses missing, failed, stale and extra-load evidence',()=>{
 expect(()=>validateTrace(trace(),'revision')).not.toThrow()
 for(const mutate of [(t:any)=>t.scenarios.pop(),(t:any)=>t.scenarios[0].N.writes++,(t:any)=>t.scenarios[1].passed=false,(t:any)=>t.scenarios[2].N.view++,(t:any)=>t.scenarios[3].etagPreserved=false,(t:any)=>t.scenarios[4].B.panel=1,(t:any)=>t.scenarios[4].N.other=NaN,(t:any)=>t.scenarios[5].maxViewInFlight=2,(t:any)=>t.scenarios[6].id=t.scenarios[0].id,(t:any)=>t.appRevision='old']){
  const t=trace();mutate(t);expect(()=>validateTrace(t,'revision')).toThrow('010')
 }
 expect(()=>validateTrace(null,'revision')).toThrow()
})
