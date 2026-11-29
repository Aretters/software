// @vitest-environment jsdom
import React,{act} from 'react'
import {afterEach,expect,test,vi} from 'vitest'
import {validateActivity} from './student/CourseActivity'
import {parseRoute} from './navigation/route'
import {Courses} from './courses/Courses'
import {dom,click,deferred} from '../../../tests/fixtures/enhancements/dom'
import {CourseActivity} from './student/CourseActivity'
import {Join} from './student/Join'

afterEach(()=>vi.unstubAllGlobals())
test('course restoration validates the current group with reads only',async()=>{
 const replies=[{activityId:'a',courseId:'c',groupId:'g',groupName:'甲'},{course:{id:'c',name:'自然'},role:'student',myGroup:{groupId:'g'},activities:[{activityId:'a',name:'練習'}]}]
 const fetch=vi.fn(async()=>Response.json(replies.shift()))
 vi.stubGlobal('fetch',fetch)
 expect(await validateActivity('c','a')).toMatchObject({activityName:'練習'})
 expect(fetch.mock.calls).toHaveLength(2)
})
test('course mismatch blocks restoration before any activity read',async()=>{
 const fetch=vi.fn(async()=>Response.json({activityId:'a',courseId:'other',groupId:'g',groupName:'甲'}))
 vi.stubGlobal('fetch',fetch)
 expect(await validateActivity('c','a')).toBeUndefined()
 expect(fetch).toHaveBeenCalledTimes(1)
})
test('activity destinations keep projection priority and require both course IDs',()=>{
 expect(parseRoute('/student?courses=1&screen=course-activity&courseId=c&activity=a')).toMatchObject({screen:'course-activity',activityId:'a'})
 expect(parseRoute('/student?courses=1&screen=course-activity&courseId=c').error).toBeTruthy()
 expect(parseRoute('/student?leaderboard=a&history=1').view).toBe('public')
})

// 011 T004: the student course home and the two-step activity entry. Rendering and refreshing must send only reads;
// an activity is entered only after an explicit click on that activity.
const studentHome={uid:'u1',displayName:'甲',groups:[{courseId:'c1',courseName:'自然課',courseCode:'ABCDEFGHIJ',groupId:'g1',groupName:'甲組',membershipId:'m1'}]}
const studentDetail={course:{id:'c1',name:'自然課',code:'ABCDEFGHIJ'},role:'student',leaderboard:null,myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[{activityId:'a1',name:'練習',activityCode:'123456',phase:'answer'}]}
function jsonReply(body:unknown){return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}})}
async function settle(){await act(async()=>{await new Promise(r=>setTimeout(r,30))})}
test('student course page reads only, and a single explicit click enters the activity',async()=>{
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/account'))return jsonReply(studentHome)
  if(path.endsWith('/student/courses/c1'))return jsonReply(studentDetail)
  if(path.includes('/student/courses/activities/a1/enter'))return jsonReply({})
  return new Response(JSON.stringify({code:'NOT_FOUND'}),{status:404,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Courses role="student" screen="home" courseId="c1" onNavigate={()=>{}}/>)
 await settle()
 // Rendering the course page sends reads only.
 expect(f.el.textContent).toContain('練習')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
 // Refresh of the group score is a read.
 const refresh=[...f.el.querySelectorAll('button')].find(b=>b.textContent==='更新成績') as HTMLButtonElement
 await click(refresh)
 await settle()
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
 // Only the explicit activity click performs the enter request, exactly once.
 const enter=[...f.el.querySelectorAll('button')].find(b=>b.textContent?.startsWith('練習')) as HTMLButtonElement
 expect(enter).toBeTruthy()
 await click(enter)
 await settle()
 const writes=calls.filter(c=>c.method==='POST')
 expect(writes.map(c=>c.url)).toEqual([expect.stringContaining('/student/courses/activities/a1/enter')])
})

// 011 T004: while the course membership is still being verified, no private activity content is shown; the content
// appears only after the server confirms the membership. Verification sends reads only.
test('activity content stays hidden until the delayed verification succeeds',async()=>{
 const calls:{method:string;url:string}[]=[]
 const detail=deferred<Response>()
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/session'))return jsonReply({activityId:'a1',groupId:'g1',groupName:'甲組',courseId:'c1'})
  if(path.endsWith('/student/courses/c1'))return detail.promise
  return new Response(JSON.stringify({code:'NOT_FOUND'}),{status:404,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<CourseActivity courseId="c1" activityId="a1" navigate={()=>{}}/>)
 await settle()
 // Pending: only the verifying status is visible; no group, activity, or answer content.
 expect(f.el.textContent).toContain('正在驗證活動與組籍')
 expect(f.el.textContent).not.toContain('練習')
 expect(f.el.textContent).not.toContain('甲組')
 expect(f.el.querySelector('input[name="activityCode"]')).toBeNull()
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
 // The server confirms the membership; only then is the activity shown.
 detail.resolve(jsonReply({course:{id:'c1',name:'自然課'},role:'student',leaderboard:null,myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[{activityId:'a1',name:'練習',activityCode:'123456',phase:'answer'}]}))
 await settle()
 expect(f.el.textContent).not.toContain('正在驗證活動與組籍')
 expect(f.el.textContent).toContain('自然課 · 練習')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T004: the three phases of a verified group's activity page render from the server view: waiting before the
// teacher starts, answering while open, and results after the activity ends. Each state is a read-only render.
test.each([
 ['prepare','等待老師開始活動'],
 ['answer','作答中'],
 ['results','搶答結果'],
])('the %s phase renders its state from the server view',async(phase,expected)=>{
 const view={phase,activityId:'a1',name:'練習',rulesVersion:'legacy',rulesEdition:1,profile:'base',mode:'scoring-priority',publicScoresEnabled:false,revision:1,viewerRole:'student',questions:[{questionNo:'1',ordinal:1,kind:'short',content:'第一題',status:'open'}],groups:[{id:'g1',name:'甲組'}],results:[],resolvedResults:[],submissions:[],units:[],activityRevision:1}
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.includes('/student/activities/a1/view'))return new Response(JSON.stringify(view),{status:200,headers:{'content-type':'application/json','X-Server-Time':String(Date.now())}})
  return new Response(JSON.stringify({code:'NOT_FOUND'}),{status:404,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Join verified={{activityId:'a1',groupId:'g1',groupName:'甲組',courseId:'c1'}}/>)
 await settle()
 expect(f.el.textContent).toContain(expected)
 expect(f.el.textContent).toContain('甲組')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T004: the student course home lists the joined courses from reads alone.
test('the student course home lists joined courses with reads only',async()=>{
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/account'))return jsonReply({uid:'u1',displayName:'甲',groups:[{courseId:'c1',courseName:'自然課',courseCode:'ABCDEFGHIJ',groupId:'g1',groupName:'甲組',membershipId:'m1'}]})
  return new Response(JSON.stringify({code:'NOT_FOUND'}),{status:404,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Courses role="student" screen="home" onNavigate={()=>{}}/>)
 await settle()
 expect(f.el.textContent).toContain('自然課')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})

// 011 T004: going back from the activity or the course page is navigation only: no write request is sent.
test('going back from the activity and the course page sends no write',async()=>{
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/session'))return jsonReply({activityId:'a1',groupId:'g1',groupName:'甲組',courseId:'c1'})
  if(path.endsWith('/student/courses/c1'))return jsonReply({course:{id:'c1',name:'自然課',code:'ABCDEFGHIJ'},role:'student',leaderboard:null,myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[{activityId:'a1',name:'練習',activityCode:'123456',phase:'answer'}]})
  if(path.endsWith('/student/account'))return jsonReply({uid:'u1',displayName:'甲',groups:[{courseId:'c1',courseName:'自然課',courseCode:'ABCDEFGHIJ',groupId:'g1',groupName:'甲組',membershipId:'m1'}]})
  return new Response(JSON.stringify({code:'NOT_FOUND'}),{status:404,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 // Back from the activity page to the same course.
 const navigate=vi.fn()
 const activityPage=dom()
 await activityPage.render(<CourseActivity courseId="c1" activityId="a1" navigate={navigate}/>)
 await settle()
 const sameCourse=[...activityPage.el.querySelectorAll('button')].find(b=>b.textContent==='返回同一課程') as HTMLButtonElement
 expect(sameCourse).toBeTruthy()
 await click(sameCourse)
 expect(navigate).toHaveBeenCalledTimes(1)
 expect(String(navigate.mock.calls[0][0])).toContain('screen=course')
 expect(String(navigate.mock.calls[0][0])).toContain('courseId=c1')
 // Back from the course page to my courses.
 const onNavigate=vi.fn()
 const coursePage=dom()
 await coursePage.render(<Courses role="student" screen="course" courseId="c1" onNavigate={onNavigate}/>)
 await settle()
 const back=[...coursePage.el.querySelectorAll('button')].find(b=>b.textContent==='← 我的課程') as HTMLButtonElement
 expect(back).toBeTruthy()
 await click(back)
 await settle()
 expect(onNavigate).toHaveBeenCalledTimes(1)
 expect(onNavigate.mock.calls[0][0]).toBe('home')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})
