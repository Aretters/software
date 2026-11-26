import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {testApp} from '../fixtures/teacher-onboarding/app'
import {seedHistoricalActivity} from '../fixtures/activity-history'

test('creating a new activity does not backfill or change four historical policy families',async()=>{
 const f=testApp();try{
  const a=await f.account()
  for(const extra of [{profile:'base'},{profile:'extended'},{rulesVersion:'classroom-v1',rulesEdition:1},{rulesVersion:'classroom-v1',rulesEdition:2}])for(const phase of ['prepare','answer','results']){
   const old=await seedHistoricalActivity(f.db,a.cookie,{name:'historical',requestId:randomUUID(),...extra})
   if(phase!=='prepare')await f.db.execute([{sql:"UPDATE activity SET phase='answer' WHERE id=?",params:[old.activityId]}])
   if(phase==='results')await f.db.execute([{sql:"UPDATE activity SET phase='results' WHERE id=?",params:[old.activityId]}])
  }
  const statements=[{sql:'SELECT * FROM activity ORDER BY id',mode:'all' as const},{sql:'SELECT * FROM activity_rules ORDER BY activity_id',mode:'all' as const},{sql:'SELECT * FROM operation_receipt ORDER BY activity_id',mode:'all' as const}]
  const before=await f.db.execute(statements)
  const next=(await f.req('/teacher/activities',{name:'new',requestId:randomUUID()},a.cookie)).json()
  const after=await f.db.execute(statements.map(s=>({...s,sql:s.sql.replace(' ORDER BY',s.sql.includes('FROM activity ORDER')?' WHERE id<>? ORDER BY':' WHERE activity_id<>? ORDER BY'),params:[next.activityId]})))
  expect(after).toEqual(before)
 }finally{await f.close()}
})
