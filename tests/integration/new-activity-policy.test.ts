import { test, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { testApp } from '../fixtures/teacher-onboarding/app'

test('new HTTP creates edition2 for omitted or explicit policy, replays once, rejects old policy without side effects',async()=>{
 const f=testApp();try{
  const a=await f.account()
  for(const extra of [{},{rulesVersion:'classroom-v1',rulesEdition:2}]){
   const body={name:'新課堂',requestId:randomUUID(),...extra}
   const created=await f.req('/teacher/activities',body,a.cookie)
   expect(created.statusCode).toBe(201);expect(created.json()).toMatchObject({rulesVersion:'classroom-v1',rulesEdition:2})
   const repeat=await f.req('/teacher/activities',body,a.cookie);expect(repeat.statusCode).toBe(200);expect(repeat.json()).toEqual(created.json())
  }
  for(const extra of [{rulesEdition:1},{profile:'base'},{rulesEdition:'2'},{rulesEdition:null},{creationPolicyOrigin:'historical'},{durationSeconds:0},{durationSeconds:3601},{name:'x'.repeat(81)},{name:''}]){
   expect((await f.req('/teacher/activities',{name:'新課堂',requestId:randomUUID(),...extra},a.cookie)).statusCode).toBe(400)
  }
  const [count]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM activity',mode:'get'}]);expect(count.n).toBe(2)
 }finally{await f.close()}
})

test('creation validates current identity, concurrent intent and legal boundaries',async()=>{
 const f=testApp();try{
  const a=await f.account(), body={name:'x'.repeat(80),requestId:randomUUID(),durationSeconds:3600}
  expect((await f.req('/teacher/activities',body)).statusCode).toBe(401)
  const replies=await Promise.all(Array.from({length:10},()=>f.req('/teacher/activities',body,a.cookie)))
  expect(replies.every(r=>[200,201,503].includes(r.statusCode))).toBe(true)
  expect(new Set(replies.filter(r=>r.statusCode!==503).map(r=>r.json().activityId)).size).toBe(1)
  expect((await f.req('/teacher/activities',{...body,name:'changed'},a.cookie)).statusCode).toBe(409)
  await f.db.execute([{sql:'DELETE FROM session'}])
  expect((await f.req('/teacher/activities',body,a.cookie)).statusCode).toBe(401)
 }finally{await f.close()}
})

test('exact UTF8 body limit and valid timer/name boundaries; every rejection rolls back',async()=>{
 const f=testApp();try{
  const a=await f.account()
  for(const durationSeconds of [null,1,3600])expect((await f.req('/teacher/activities',{name:'文',requestId:randomUUID(),durationSeconds},a.cookie)).statusCode).toBe(201)
  const text=JSON.stringify({name:'bytes',requestId:randomUUID()})
  const raw=(size:number)=>f.entries.teacher.inject({method:'POST',url:'/teacher/activities',payload:text+' '.repeat(size-Buffer.byteLength(text)),headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173',cookie:a.cookie,'content-type':'application/json'}})
  expect((await raw(4096)).statusCode).toBe(201);expect((await raw(4097)).statusCode).toBe(413)
  for(const extra of [{durationSeconds:'1'},{durationSeconds:1.5},{requestId:'bad'},{name:'bad\nname'},{rulesVersion:'unknown'},{rulesEdition:3}])
   expect((await f.req('/teacher/activities',{name:'bad',requestId:randomUUID(),...extra},a.cookie)).statusCode).toBe(400)
  const [count]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM activity',mode:'get'}]);expect(count.n).toBe(4)
 }finally{await f.close()}
})
