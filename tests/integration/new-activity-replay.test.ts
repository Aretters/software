import { test, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { testApp } from '../fixtures/teacher-onboarding/app'
import { seedHistoricalActivity } from '../fixtures/activity-history'

test('original classroom and JSON intent parsers preserve historical IDs, hashes and editions',async()=>{
 const f=testApp();try{
  const a=await f.account()
  for(const extra of [{profile:'base'},{},{rulesVersion:'classroom-v1'},{rulesVersion:'classroom-v1',rulesEdition:1},{rulesVersion:'classroom-v1',rulesEdition:2}]){
   const body={name:'原課堂',requestId:randomUUID(),...extra},old=await seedHistoricalActivity(f.db,a.cookie,body)
   const before=await f.db.execute([{sql:'SELECT * FROM operation_receipt WHERE activity_id=?',params:[old.activityId],mode:'all'}])
   for(let n=0;n<10;n++){
    const reply=await f.req('/teacher/activities',body,a.cookie)
    expect(reply.statusCode,reply.body).toBe(200);expect(reply.json().activityId).toBe(old.activityId)
   }
   expect(await f.db.execute([{sql:'SELECT * FROM operation_receipt WHERE activity_id=?',params:[old.activityId],mode:'all'}])).toEqual(before)
   expect((await f.req('/teacher/activities',{...body,name:'改名'},a.cookie)).statusCode).toBe(409)
  }
 }finally{await f.close()}
})

test('name-only historical receipts replay minimally; unverifiable fields and broken stored responses fail closed',async()=>{
 const f=testApp();try{
  const a=await f.account(),body={name:'name only',requestId:randomUUID()}
  const old=await seedHistoricalActivity(f.db,a.cookie,body)
  await f.db.execute([{sql:'DELETE FROM operation_receipt WHERE activity_id=?',params:[old.activityId]}])
  expect((await f.req('/teacher/activities',body,a.cookie)).json().activityId).toBe(old.activityId)
  const extra=await f.req('/teacher/activities',{...body,durationSeconds:10},a.cookie)
  expect(extra.statusCode).toBe(409);expect(extra.json().code).toBe('CREATE_INTENT_UNVERIFIABLE')
  const next={name:'new',requestId:randomUUID()},made=(await f.req('/teacher/activities',next,a.cookie)).json()
  await f.db.execute([{sql:"UPDATE operation_receipt SET response='not-json' WHERE activity_id=?",params:[made.activityId]}])
  const broken=await f.req('/teacher/activities',next,a.cookie);expect(broken.statusCode).toBe(409)
  const [count]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM activity',mode:'get'}]);expect(count.n).toBe(2)
 }finally{await f.close()}
})
