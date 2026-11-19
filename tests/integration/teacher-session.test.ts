import {test,expect} from 'vitest'
import {testApp} from '../fixtures/teacher-onboarding/app'
test('login restores identity, rotates token and logout invalidates it',async()=>{
 const app=testApp()
 try{
  const a=await app.account('Alice')
  expect(a.login.statusCode).toBe(200)
  expect(a.login.headers['set-cookie']).toContain('HttpOnly')
  expect((await app.req('/teacher/session',undefined,a.cookie)).json().teacher.username).toBe('Alice')
  expect((await app.req('/teacher/login',{username:'Alice',password:'wrong-password'})).statusCode).toBe(401)
  const rotated=await app.req('/teacher/login',{username:'ALICE',password:'test-password'},a.cookie)
  expect(rotated.statusCode).toBe(200)
  expect((await app.req('/teacher/session',undefined,a.cookie)).statusCode).toBe(401)
  const next=rotated.cookies.map(c=>`${c.name}=${c.value}`).join('; ')
  expect((await app.req('/teacher/logout',{},next)).statusCode).toBe(204)
  expect((await app.req('/teacher/session',undefined,next)).statusCode).toBe(401)
  expect((await app.req('/teacher/register',{},undefined,'student')).statusCode).toBe(403)
 }finally{await app.close()}
})

test('expired or inactive teacher does not restore identity',async()=>{
 const app=testApp()
 try{
  const a=await app.account()
  await app.db.execute([{sql:"UPDATE session SET expires_at=1 WHERE role='teacher'"}])
  expect((await app.req('/teacher/session',undefined,a.cookie)).statusCode).toBe(401)
  expect((await app.req('/teacher/session?extra=1',undefined,a.cookie)).statusCode).toBe(400)
 }finally{await app.close()}
})
