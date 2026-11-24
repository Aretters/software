// @vitest-environment jsdom
import React from 'react'
import {test,expect,vi,afterEach} from 'vitest'
import {dom,click,deferred} from '../../../tests/fixtures/enhancements/dom'
import {History} from './student/History'

afterEach(()=>{vi.unstubAllGlobals();window.history.replaceState(null,'','/')})
const button=(el:HTMLElement,text:string)=>Array.from(el.querySelectorAll('button')).find(b=>b.textContent===text)
const settle=()=>new Promise(r=>setTimeout(r,0))
type Handler=(url:string,init?:RequestInit)=>Response|Promise<Response>
/** Longest matching route wins; "METHOD /path" keys only match that method. */
function routes(table:Record<string,Handler>){
 const calls:[string,RequestInit|undefined][]=[]
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  calls.push([url,init])
  const method=init?.method??'GET'
  const key=Object.keys(table).filter(k=>{const [m,p]=k.includes(' ')?k.split(' '):['GET',k];return m===method&&url.startsWith(p)}).sort((a,b)=>b.length-a.length)[0]
  if(!key)throw Error('unexpected '+method+' '+url)
  return table[key](url,init)
 }))
 return calls
}

test('Google history sign-in is separate from Sheets authorization and grants no answering rights; it only navigates to Google',async()=>{
 const f=dom(),navigate=vi.fn()
 const calls=routes({'/student/identity/me':()=>Response.json({signedIn:false}),'POST /student/identity/google/start':()=>Response.json({authorizationUrl:'https://accounts.google.com/o/oauth2/v2/auth?x=1'})})
 try{
  await f.render(<History role="student" navigate={navigate}/>);await settle()
  expect(f.el.textContent).toContain('與「Google 試算表授權」分開');expect(f.el.textContent).toContain('不會給你作答資格')
  await click(button(f.el,'使用 Google 登入歷史紀錄')!)
  expect(JSON.parse(String(calls.at(-1)![1]!.body))).toEqual({purpose:'login',returnTo:'/student?history=1'})
  expect(navigate).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1')
  expect(JSON.stringify(calls)).not.toMatch(/token/i)
 }finally{await f.close()}
})

test('a non-Google authorization URL is refused instead of followed',async()=>{
 const f=dom(),navigate=vi.fn()
 routes({'/student/identity/me':()=>Response.json({signedIn:false}),'POST /student/identity/google/start':()=>Response.json({authorizationUrl:'https://evil.test/login'})})
 try{
  await f.render(<History role="student" navigate={navigate}/>);await settle()
  await click(button(f.el,'使用 Google 登入歷史紀錄')!)
  expect(navigate).not.toHaveBeenCalled();expect(f.el.querySelector('[role=alert]')?.textContent).toContain('登入網址不正確')
 }finally{await f.close()}
})

test('callback errors are explained, empty history is clear, and the result is removed from the address bar',async()=>{
 const f=dom()
 window.history.replaceState(null,'','/student?history=1&identity=error&reason=GROUP_SESSION_REQUIRED')
 routes({'/student/identity/me':()=>Response.json({signedIn:true,displayName:'小明'}),'/student/history':()=>Response.json({items:[],nextCursor:null})})
 try{
  await f.render(<History role="student"/>);await settle()
  expect(f.el.querySelector('[role=alert]')?.textContent).toContain('組密碼已重設')
  expect(window.location.search).toBe('?history=1')
  expect(f.el.textContent).toContain('目前沒有可查看的紀錄；請先加入小組並綁定')
 }finally{await f.close()}
})

test('two memberships in one activity open by exact membership; unlink removes only that row; expiry returns to sign-in',async()=>{
 const f=dom(),items=[{membershipId:'00000000-0000-4000-8000-000000000001',activityId:'act',activityName:'第一場',groupName:'甲',phase:'results'},{membershipId:'00000000-0000-4000-8000-000000000002',activityId:'act',activityName:'第一場',groupName:'乙',phase:'results'}]
 let expired=false
 const calls=routes({
  '/student/identity/me':()=>Response.json({signedIn:true,displayName:'小明'}),
  '/student/history/act':url=>expired?Response.json({code:'HISTORY_LOGIN_REQUIRED',message:'請先用 Google 登入歷史紀錄'},{status:401}):Response.json({activityName:'第一場',groupName:url.endsWith('0001')?'甲':'乙',membershipId:'x',wagerScore:3,speedScore:4,totalScore:7,rows:[{questionNo:'1',content:'題',answerText:'答',wager:3,status:'correct',wagerScore:3,speedScore:4,pendingSpeedReason:null},{questionNo:'2',content:'開放中',answerText:'答2',wager:1,status:'unpublished'}]}),
  '/student/history':()=>Response.json({items,nextCursor:null}),
  'DELETE /student/history/act/memberships':()=>Response.json({unlinked:true}),
 })
 try{
  await f.render(<History role="student"/>);await settle()
  await click(button(f.el,'第一場 · 乙 · 已結束')!)
  expect(calls.at(-1)![0]).toBe('/student/history/act?membershipId=00000000-0000-4000-8000-000000000002')
  expect(f.el.textContent).toContain('第一場 · 乙');expect(f.el.textContent).toContain('本題尚未公布判定');expect(f.el.textContent).toContain('未公布')
  await click(f.el.querySelectorAll('li')[0].querySelectorAll('button')[1] as HTMLButtonElement)
  expect(calls.at(-1)![1]?.method).toBe('DELETE');expect(f.el.querySelectorAll('li')).toHaveLength(1)
  expect(f.el.textContent).toContain('老師的活動紀錄不受影響')
  expired=true
  await click(button(f.el,'第一場 · 乙 · 已結束')!)
  expect(button(f.el,'使用 Google 登入歷史紀錄')).toBeTruthy()
 }finally{await f.close()}
})

test('teacher: an unlinked account is asked to link; legacy activities show "not provided"; a stale detail response is ignored',async()=>{
 const slow=deferred<Response>()
 let linked=false
 routes({
  '/teacher/identity/me':()=>Response.json({signedIn:true,displayName:'王老師',teacherLinked:linked}),
  '/teacher/history/old':()=>slow.promise,
  '/teacher/history/new':()=>Response.json({name:'舊活動',scoreBreakdown:'not-provided',groups:[{name:'甲',totalScore:5,wagerScore:null,speedScore:null,rank:1}],questions:[]}),
  '/teacher/history':()=>Response.json({items:[{activityId:'old',name:'第一場',phase:'results'},{activityId:'new',name:'舊活動',phase:'results'}],nextCursor:null}),
 })
 const f=dom()
 try{
  await f.render(<History role="teacher"/>);await settle()
  expect(f.el.textContent).toContain('尚未連結老師帳號');expect(f.el.querySelectorAll('li')).toHaveLength(0)
 }finally{await f.close()}
 linked=true
 const g=dom()
 try{
  await g.render(<History role="teacher"/>);await settle()
  void click(button(g.el,'第一場 · 已結束')!)
  await click(button(g.el,'舊活動 · 已結束')!)
  slow.resolve(Response.json({name:'第一場',scoreBreakdown:'provided',groups:[],questions:[]}));await settle()
  expect(g.el.textContent).toContain('未提供押注分與搶答分的拆分');expect(g.el.textContent).toContain('未提供')
  expect(g.el.querySelector('h3')?.textContent).toBe('舊活動')
 }finally{await g.close()}
})
