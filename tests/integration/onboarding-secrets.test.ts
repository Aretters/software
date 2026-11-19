import {test,expect,vi} from 'vitest'
import {testApp} from '../fixtures/teacher-onboarding/app'
test('passwords and token values stay out of JSON, stored records and logs',async()=>{
 const app=testApp();const log=vi.spyOn(console,'log').mockImplementation(()=>{}),err=vi.spyOn(console,'error').mockImplementation(()=>{})
 try{
  const a=await app.account('secret_test')
  expect(a.registration.statusCode).toBe(201)
  const token=a.login.cookies[0].value
  const [rows]=await app.db.execute([{sql:'SELECT * FROM teacher',mode:'all'}])
  const [sessions]=await app.db.execute([{sql:'SELECT * FROM session',mode:'all'}])
  const rejected=await app.req('/teacher/login',{username:'secret_test',password:'wrong-password'})
  const output=JSON.stringify([rows,sessions,a.registration.json(),a.login.json(),rejected.json(),log.mock.calls,err.mock.calls])
  expect(output).not.toContain('test-password');expect(output).not.toContain(token)
  expect(a.login.headers['set-cookie']).toContain('HttpOnly; SameSite=Strict; Path=/teacher')
 }finally{log.mockRestore();err.mockRestore();await app.close()}
})
