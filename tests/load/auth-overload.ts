import assert from 'node:assert/strict'
import {AuthLimits,AuthBusy} from '../../apps/server/src/admission/auth-limits.ts'
export async function authOverload(){
 const limits=new AuthLimits();let executing=0,peak=0,release!:()=>void
 const gate=new Promise<void>(r=>release=r)
 const jobs=Array.from({length:24},()=>limits.compute(async()=>{executing++;peak=Math.max(peak,executing);await gate;executing--;return 'accepted'}).catch(e=>e instanceof AuthBusy?'limited':Promise.reject(e)))
 assert.equal(peak,2)
 release()
 const results=await Promise.all(jobs)
 assert.equal(results.filter(r=>r==='accepted').length,10)
 assert.equal(results.filter(r=>r==='limited').length,14)
 assert.equal(await limits.compute(async()=>true),true)
 for(let i=0;i<10;i++)assert.equal(limits.allowed('local'),true)
 assert.equal(limits.allowed('local'),false)
 return {maxConcurrent:peak,accepted:10,limited:14,recovered:true}
}
