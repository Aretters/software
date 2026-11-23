import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {gradingHttp} from '../fixtures/enhancements/grading'
import {bonusApp} from '../fixtures/bonus/app'

test('006 results restore existing guarded sessions but deny new joins and recheck credentials before receipt replay',async()=>{
 const f=await gradingHttp()
 try{
  const cookie=f.groups[0].cookie,path=`/student/activities/${f.id}/batches`
  const restored=await f.req('/student/session',undefined,cookie,'student')
  expect(restored.statusCode).toBe(200);expect(restored.json()).toMatchObject({activityId:f.id,groupId:f.groups[0].id,groupName:'A'})
  expect(restored.json().localGeneration).toMatch(/^[a-f0-9-]{36}$/)
  expect((await f.req(path,f.receipts[0],cookie,'student')).statusCode).toBe(200)
  expect((await f.join('New')).statusCode).toBe(409)
  expect((await f.join('A')).statusCode).toBe(409)
  const reset=await f.req(f.base+`/groups/${f.groups[0].id}/password-reset`,{newPassword:'new-password',expectedCredentialRevision:1,requestId:randomUUID()},f.owner.cookie)
  expect(reset.statusCode).toBe(200)
  expect((await f.req('/student/session',undefined,cookie,'student')).statusCode).toBe(401)
  expect((await f.req(path,f.receipts[0],cookie,'student')).statusCode).toBe(401)
  expect((await f.req('/student/session',undefined,f.groups[1].cookie,'student')).statusCode).toBe(200)
  await f.db.execute([{sql:'UPDATE session SET expires_at=1 WHERE activity_id=? AND group_id=?',params:[f.id,f.groups[1].id]}])
  expect((await f.req('/student/session',undefined,f.groups[1].cookie,'student')).statusCode).toBe(401)
  await f.db.execute([{sql:'UPDATE group_credential SET credential_revision=credential_revision+1 WHERE activity_id=? AND group_id=?',params:[f.id,f.groups[2].id]}])
  expect((await f.req('/student/session',undefined,f.groups[2].cookie,'student')).statusCode).toBe(401)
  const [counts]=await f.db.execute([{sql:'SELECT COUNT(*) AS n FROM submission WHERE activity_id=?',params:[f.id],mode:'get'}]);expect(counts).toEqual({n:10})
 }finally{await f.close()}
},15000)

test('existing pre-006 group sessions restore without adding credentials or guard rows',async()=>{
 const f=await bonusApp()
 try{
  const before=await f.req('/student/session',undefined,f.students[0],'student');expect(before.statusCode).toBe(200)
  await f.start();await f.req(`/teacher/activities/${f.id}/end`,{},f.owner.cookie)
  expect((await f.req('/student/session',undefined,f.students[0],'student')).json()).toEqual(before.json())
  const [counts]=await f.db.execute([{sql:'SELECT (SELECT COUNT(*) FROM group_credential WHERE activity_id=?) AS credentials,(SELECT COUNT(*) FROM student_session_guard) AS guards',params:[f.id],mode:'get'}]);expect(counts).toEqual({credentials:0,guards:0})
 }finally{await f.close()}
})
