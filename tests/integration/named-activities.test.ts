import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {testApp} from '../fixtures/teacher-onboarding/app'
test('named activities validate, replay ten times and isolate operation IDs',async()=>{
 const app=testApp()
 try{
  const a=await app.account(),b=await app.account()
  for(const name of [' ','文'.repeat(81),'bad\nname'])expect((await app.req('/teacher/activities',{name,requestId:randomUUID()},a.cookie)).statusCode).toBe(400)
  expect((await app.req('/teacher/activities',{name:'課堂',requestId:'invalid'},a.cookie)).statusCode).toBe(400)
  expect((await app.req('/teacher/activities',{name:'課堂',requestId:randomUUID(),owner_teacher_id:'someone'},a.cookie)).statusCode).toBe(400)
  const payload={name:'午餐課堂',requestId:randomUUID()}
  const results=await Promise.all(Array.from({length:10},()=>app.req('/teacher/activities',payload,a.cookie)))
  expect(results.filter(r=>r.statusCode===201)).toHaveLength(1)
  expect(results.every(r=>[200,201].includes(r.statusCode))).toBe(true)
  expect(new Set(results.map(r=>r.json().activityId)).size).toBe(1)
  expect((await app.req('/teacher/activities',{...payload,name:'另一堂'},a.cookie)).statusCode).toBe(409)
  expect((await app.req('/teacher/activities',payload,b.cookie)).statusCode).toBe(201)
  expect((await app.req('/teacher/activities',undefined,a.cookie)).json().activities).toHaveLength(1)
  for(const name of ['文','文'.repeat(80)]) expect((await app.req('/teacher/activities',{name,requestId:randomUUID()},a.cookie)).statusCode).toBe(201)
  expect((await app.req('/teacher/activities',payload)).statusCode).toBe(401)
 }finally{await app.close()}
})
