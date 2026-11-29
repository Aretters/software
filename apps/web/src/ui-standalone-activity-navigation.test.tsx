// @vitest-environment jsdom
import React,{act} from 'react'
import {afterEach,expect,test,vi} from 'vitest'
import {dom,input,submit} from '../../../tests/fixtures/enhancements/dom'
import {Join} from './student/Join'
import {parseRoute} from './navigation/route'

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})

// 011 T012: the standalone activity-code screen is a secondary entry. It must route to the join form, and a malformed
// code must be refused in the browser without any write request.
test('the activity-code screen routes to the standalone join form',()=>{
 expect(parseRoute('/student?courses=1&screen=activity-code')).toMatchObject({role:'student',screen:'activity-code'})
 expect(parseRoute('/teacher?courses=1&screen=activity-code').screen).not.toBe('activity-code')
})

test('a malformed standalone code is refused locally with no write request',async()=>{
 const fetch=vi.fn(async()=>new Response(JSON.stringify({code:'UNAUTHORIZED'}),{status:401,headers:{'content-type':'application/json'}}))
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Join standalone/>)
 const form=f.el.querySelector('form') as HTMLFormElement
 expect(form).toBeTruthy()
 await input(form.querySelector('input[name="activityCode"]') as HTMLInputElement,'12ab')
 await input(form.querySelector('input[name="groupName"]') as HTMLInputElement,'甲')
 await submit(form)
 expect(f.el.textContent).toContain('請輸入 6 位活動代碼及組名')
 const calls=fetch.mock.calls as unknown as [string,RequestInit?][]
 expect(calls.every(([,init])=>(init?.method??'GET')==='GET')).toBe(true)
 expect(calls.some(([url])=>String(url).includes('/student/activities/join'))).toBe(false)
})

// 011 T011: a refused join shows the server's message once; the form is not retried automatically.
test('a refused join shows the server message and sends exactly one request',async()=>{
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  if(init?.method==='POST')return new Response(JSON.stringify({code:'ACTIVITY_NOT_FOUND',message:'找不到這個活動代碼'}),{status:404,headers:{'content-type':'application/json'}})
  return new Response(JSON.stringify({code:'UNAUTHORIZED'}),{status:401,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Join standalone/>)
 const form=f.el.querySelector('form') as HTMLFormElement
 await input(form.querySelector('input[name="activityCode"]') as HTMLInputElement,'123456')
 await input(form.querySelector('input[name="groupName"]') as HTMLInputElement,'甲組')
 await submit(form)
 await act(async()=>{await new Promise(r=>setTimeout(r,30))})
 expect(f.el.textContent).toContain('找不到這個活動代碼')
 const posts=(fetch.mock.calls as unknown as [string,RequestInit?][]).filter(([,init])=>init?.method==='POST')
 expect(posts).toHaveLength(1)
})

// 011 T011: when the verified session expires, the group and activity content is cleared and the user is asked to join again.
test('an expired verified session clears the group content and asks to join again',async()=>{
 const fetch=vi.fn(async()=>new Response(JSON.stringify({code:'UNAUTHORIZED'}),{status:401,headers:{'content-type':'application/json'}}))
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Join verified={{activityId:'a1',groupId:'g1',groupName:'甲組',courseId:'c1'}}/>)
 await act(async()=>{await new Promise(r=>setTimeout(r,30))})
 expect(f.el.textContent).toContain('加入狀態已過期，請重新加入')
 expect(f.el.textContent).not.toContain('甲組')
})

// 011 T012 (U2 table): an explicit standalone code entry restores a valid standalone session, and shows the code form
// when the session is missing or expired.
const jsonBody=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','X-Server-Time':String(Date.now())}})
test('a valid standalone session is restored; a missing or expired session shows the code form',async()=>{
 const restore=vi.fn(async(url:string|URL|Request)=>{
  const path=String(url)
  if(path.endsWith('/student/session'))return jsonBody(200,{activityId:'a1',groupId:'g1',groupName:'甲組',courseId:null})
  if(path.includes('/student/activities/a1/view'))return jsonBody(200,{phase:'prepare',activityId:'a1',name:'練習',rulesVersion:'legacy',rulesEdition:1,profile:'base',mode:'scoring-priority',publicScoresEnabled:false,revision:1,viewerRole:'student',questions:[],groups:[],results:[],resolvedResults:[],submissions:[],units:[],activityRevision:1})
  return jsonBody(404,{code:'NOT_FOUND'})
 })
 vi.stubGlobal('fetch',restore)
 const restored=dom()
 await restored.render(<Join standalone/>)
 await act(async()=>{await new Promise(r=>setTimeout(r,30))})
 expect(restored.el.textContent).toContain('甲組')
 expect(restored.el.querySelector('input[name="activityCode"]')).toBeNull()

 const expired=vi.fn(async()=>jsonBody(401,{code:'UNAUTHORIZED'}))
 vi.stubGlobal('fetch',expired)
 const missing=dom()
 await missing.render(<Join standalone/>)
 await act(async()=>{await new Promise(r=>setTimeout(r,30))})
 expect(missing.el.querySelector('input[name="activityCode"]')).toBeTruthy()
})

// 011 T012 (U2 table): a course activity code typed into the standalone form is refused with a pointer back to My Courses.
test('a course activity code is refused in the standalone form and points to My Courses',async()=>{
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  if(init?.method==='POST')return jsonBody(403,{code:'COURSE_LOGIN_REQUIRED',message:'這是課程活動，請用 Google 帳號從「我的課程」進入'})
  return jsonBody(401,{code:'UNAUTHORIZED'})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Join standalone/>)
 const form=f.el.querySelector('form') as HTMLFormElement
 await input(form.querySelector('input[name="activityCode"]') as HTMLInputElement,'123456')
 await input(form.querySelector('input[name="groupName"]') as HTMLInputElement,'甲組')
 await submit(form)
 await act(async()=>{await new Promise(r=>setTimeout(r,30))})
 expect(f.el.textContent).toContain('從「我的課程」進入')
 expect(f.el.querySelector('input[name="activityCode"]')).toBeTruthy()
})

// 011 T012 (U2 table): a Google sign-in return goes back to the same student courses page only after validation.
test('a Google sign-in return is accepted only for the student courses page',async()=>{
 const {safeReturnTarget}=await import('./navigation/route')
 expect(safeReturnTarget('/student?courses=1','student')).toBe('/student?courses=1')
 expect(safeReturnTarget('https://evil.example/student?courses=1','student')).toBeUndefined()
 expect(safeReturnTarget('/teacher?courses=1','student')).toBeUndefined()
})
