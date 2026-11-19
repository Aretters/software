import {test,expect} from 'vitest'
import {testApp} from '../fixtures/teacher-onboarding/app'
test('registration validates and atomically refuses duplicate normalized accounts',async()=>{
 const app=testApp()
 try {
  const valid={displayName:'老師',username:'Alice',password:'test-password',confirmPassword:'test-password'}
  for(const patch of [{displayName:''},{displayName:'文'.repeat(41)},{username:'ab'},{username:'a'.repeat(33)},{password:'1234567'},{password:'a'.repeat(129)},{confirmPassword:'different'}]) {
   expect((await app.req('/teacher/register',{...valid,...patch})).statusCode).toBe(400)
  }
  const responses=await Promise.all([app.req('/teacher/register',valid),app.req('/teacher/register',{...valid,username:'alice'})])
  expect(responses.map(r=>r.statusCode).sort()).toEqual([201,409])
  expect(responses.find(r=>r.statusCode===201)?.cookies).toHaveLength(0)
  const [row]=await app.db.execute([{sql:'SELECT COUNT(*) n FROM teacher',mode:'get'}])
  expect(row).toEqual({n:1})
 }finally{await app.close()}
})

test.each([
 {displayName:'文',username:'abc',password:'12345678'},
 {displayName:'文'.repeat(40),username:'a'.repeat(32),password:'字'.repeat(128)},
 {displayName:'😀'.repeat(40),username:'unicode',password:'😀'.repeat(8)},
 {displayName:'空白密碼',username:'spaces',password:'        '},
])('registration accepts exact name/account/password limits %#',async(valid)=>{
 const app=testApp()
 try{
  expect((await app.req('/teacher/register',{...valid,confirmPassword:valid.password})).statusCode).toBe(201)
  expect((await app.req('/teacher/login',{username:valid.username,password:valid.password})).statusCode).toBe(200)
 }finally{await app.close()}
})
test.each([{displayName:'bad\nname'},{username:'bad-name'},{username:'中文字'},{extra:'ignored'}])('registration rejects controls, invalid account and extra fields %#',async(patch)=>{
 const app=testApp()
 try{
  expect((await app.req('/teacher/register',{displayName:'老師',username:'valid_account',password:'test-password',confirmPassword:'test-password',...patch})).statusCode).toBe(400)
 }finally{await app.close()}
})

test('environment account name is reserved without revealing its identity',async()=>{
 const app=testApp({username:'Reserved',passwordHash:''})
 try{
  const res=await app.req('/teacher/register',{displayName:'老師',username:'RESERVED',password:'test-password',confirmPassword:'test-password'})
  expect(res.statusCode).toBe(409);expect(res.body).not.toContain('Reserved')
 }finally{await app.close()}
})
