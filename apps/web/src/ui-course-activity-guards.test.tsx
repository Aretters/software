// @vitest-environment jsdom
import React,{act} from 'react'
import {afterEach,expect,test,vi} from 'vitest'
import {dom,click,deferred} from '../../../tests/fixtures/enhancements/dom'
import {Courses} from './courses/Courses'
import {CourseActivity} from './student/CourseActivity'

// 011 T009: course access guards in the browser. A revoked or mismatched course view must disappear, a signed-out
// response must show the sign-in prompt, and navigating or reloading must send no write request.
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})

const home={uid:'u1',displayName:'甲',groups:[{courseId:'c1',courseName:'自然課',courseCode:'ABCDEFGHIJ',groupId:'g1',groupName:'甲組',membershipId:'m1'}]}
const detail={course:{id:'c1',name:'自然課',code:'ABCDEFGHIJ'},role:'student',activities:[],leaderboard:null,myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'}}

function reply(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})}
async function settle(){await act(async()=>{await new Promise(r=>setTimeout(r,30))})}

function stub(detailReplies:Array<[number,unknown]>){
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/account'))return reply(200,home)
  if(path.endsWith('/student/courses/c1')){const next=detailReplies.shift()??[200,detail];return reply(next[0],next[1])}
  return reply(404,{code:'NOT_FOUND',message:'找不到'})
 })
 vi.stubGlobal('fetch',fetch)
 return calls
}

test('a course view that the server now refuses (404) disappears and sends no write',async()=>{
 const calls=stub([[200,detail],[404,{code:'NOT_FOUND',message:'找不到課程或沒有權限'}]])
 const f=dom()
 await f.render(<Courses role="student" screen="home" courseId="c1" onNavigate={()=>{}}/>)
 await settle()
 expect(f.el.textContent).toContain('本組成績摘要')
 const refresh=[...f.el.querySelectorAll('button')].find(b=>b.textContent==='更新成績') as HTMLButtonElement
 expect(refresh).toBeTruthy()
 await act(async()=>refresh.click())
 await settle()
 expect(f.el.textContent).not.toContain('本組成績摘要')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

test('an expired session (401) shows the sign-in prompt instead of the old course',async()=>{
 const calls=stub([[200,detail],[401,{code:'UNAUTHORIZED',message:'請重新登入'}]])
 const f=dom()
 await f.render(<Courses role="student" screen="home" courseId="c1" onNavigate={()=>{}}/>)
 await settle()
 const refresh=[...f.el.querySelectorAll('button')].find(b=>b.textContent==='更新成績') as HTMLButtonElement
 await act(async()=>refresh.click())
 await settle()
 expect(f.el.textContent).not.toContain('自然課')
 expect(f.el.textContent).toContain('用 Google 帳號登入後')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T009: the activity page refuses a session that does not match the requested activity or the current group.
const sessionFor=(over:Record<string,unknown>={})=>({activityId:'a1',groupId:'g1',groupName:'甲組',courseId:'c1',...over})
const detailFor=(over:Record<string,unknown>={})=>({course:{id:'c1',name:'自然課',code:'ABCDEFGHIJ'},role:'student',leaderboard:null,myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[{activityId:'a1',name:'練習',activityCode:'123456',phase:'answer'}],...over})
test.each([
 ['a different activity than the session', sessionFor({activityId:'a2'}), detailFor()],
 ['a group the server no longer assigns', sessionFor(), detailFor({myGroup:{membershipId:'m2',groupId:'g2',groupName:'乙組'}})],
])('the activity page refuses %s without showing private content or writing',async(_label,session,detail)=>{
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/session'))return reply(200,session)
  if(path.endsWith('/student/courses/c1'))return reply(200,detail)
  return reply(404,{code:'NOT_FOUND'})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<CourseActivity courseId="c1" activityId="a1" navigate={()=>{}}/>)
 await settle()
 expect(f.el.textContent).toContain('無法確認活動或目前組籍')
 expect(f.el.textContent).not.toContain('甲組')
 expect(f.el.textContent).not.toContain('練習')
 expect(f.el.querySelector('input[name="activityCode"]')).toBeNull()
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T009: a course detail that arrives after the user has already left the course must not reappear.
test('a late course response after going back does not show the course again and sends no write',async()=>{
 const calls:{method:string;url:string}[]=[]
 const late=deferred<Response>()
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/account'))return reply(200,home)
  if(path.endsWith('/student/courses/c1'))return late.promise
  return reply(404,{code:'NOT_FOUND'})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 const onNavigate=vi.fn()
 await f.render(<Courses role="student" screen="home" courseId="c1" onNavigate={onNavigate}/>)
 await settle()
 // The user goes back before the course has loaded.
 expect(f.el.textContent).not.toContain('本組成績摘要')
 await f.render(<Courses role="student" screen="home" onNavigate={onNavigate}/>)
 await settle()
 // The late response arrives after leaving the course.
 late.resolve(reply(200,detail))
 await settle()
 expect(f.el.textContent).not.toContain('本組成績摘要')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T009: the empty state of a student with no groups is explicit, reads only, and sends no write.
test('a student with no course groups sees the empty state with reads only',async()=>{
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/account'))return reply(200,{uid:'u1',displayName:'甲',groups:[]})
  return reply(404,{code:'NOT_FOUND'})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Courses role="student" screen="home" onNavigate={()=>{}}/>)
 await settle()
 expect(f.el.textContent).toContain('還沒有課程')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T011: a course with no activities shows an explicit empty state and sends no write.
test('a course with no activities shows the empty activity state with reads only',async()=>{
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/account'))return reply(200,home)
  if(path.endsWith('/student/courses/c1'))return reply(200,detailFor({activities:[]}))
  return reply(404,{code:'NOT_FOUND'})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Courses role="student" screen="course" courseId="c1" onNavigate={()=>{}}/>)
 await settle()
 expect(f.el.textContent).toContain('尚無活動')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T019: a refused activity page offers the usable recovery actions: sign in again, join a group, or return to My Courses.
test('a refused activity page offers sign-in, join-group and return actions',async()=>{
 const fetch=vi.fn(async(url:string)=>{
  if(url.endsWith('/student/session'))return reply(200,sessionFor({activityId:'a2'}))
  if(url.endsWith('/student/courses/c1'))return reply(200,detailFor())
  return reply(404,{code:'NOT_FOUND'})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<CourseActivity courseId="c1" activityId="a1" navigate={()=>{}}/>)
 await settle()
 const labels=[...f.el.querySelectorAll('button')].map(b=>b.textContent)
 expect(labels).toEqual(expect.arrayContaining(['重新登入','加入小組','返回我的課程']))
 expect(f.el.textContent).not.toContain('練習')
})
