import {test,expect} from 'vitest'
import {authOverload} from '../load/auth-overload'
import {testApp} from '../fixtures/teacher-onboarding/app'
test('password work is bounded and recovers after overload',async()=>{
 expect(await authOverload()).toEqual({maxConcurrent:2,accepted:10,limited:14,recovered:true})
})
test('HTTP authentication limits return 429 without stopping student entry',async()=>{
 const app=testApp()
 try{
  const results=await Promise.all(Array.from({length:20},()=>app.req('/teacher/register',{username:'bad'})))
  expect(results.filter(r=>r.statusCode===429)).toHaveLength(10)
  expect(results.find(r=>r.statusCode===429)?.headers['retry-after']).toBeDefined()
  expect((await app.req('/student/activities/join',{activityCode:'000000',groupName:'甲組'},undefined,'student')).statusCode).toBe(400)
 }finally{await app.close()}
})
