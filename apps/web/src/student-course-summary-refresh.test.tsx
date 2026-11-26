// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {Courses} from './courses/Courses'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
const home={uid:'s',displayName:'學生',groups:[{courseId:'c',courseName:'課程',courseCode:'1234567890',groupId:'g',groupName:'甲',membershipId:'m'}]}
const detail=(score:number)=>({course:{id:'c',name:'課程',code:'1234567890'},role:'student',myGroup:{membershipId:'m',groupId:'g',groupName:'甲'},activities:[{activityId:'a',name:'活動',phase:'answer',activityCode:'123456'}],leaderboard:null,mySummary:{membershipId:'m',groupId:'g',publishedTotalScore:score,provisional:false,activities:[{activityId:'a',participated:true,publication:'published',wagerScore:score,speedScore:0,totalScore:score,provisional:false}]}})
async function mounted(fetcher:(url:string,options?:RequestInit)=>Promise<Response>){
 vi.stubGlobal('fetch',vi.fn(fetcher));const el=document.createElement('div'),root=createRoot(el)
 await act(async()=>root.render(<Courses role="student"/>))
 const click=async(text:string)=>act(async()=>{[...el.querySelectorAll('button')].find(b=>b.textContent?.includes(text))!.click()})
 await click('課程 · 甲');return {el,root,click,close:async()=>{await act(async()=>root.unmount());vi.unstubAllGlobals()}}
}
test('[009-ROW4] refresh updates scores; network failure hides old score and retry recovers',async()=>{
 let score=3,fail=false
 const x=await mounted(async url=>{if(url.endsWith('/account'))return Response.json(home);if(fail)throw Error('network');return Response.json(detail(score))})
 try{
  expect(x.el.textContent).toContain('課程已公布總分：3');score=-2;await x.click('更新成績');expect(x.el.textContent).toContain('課程已公布總分：-2')
  fail=true;await x.click('更新成績');expect(x.el.textContent).not.toContain('課程已公布總分');expect(x.el.textContent).toContain('請重試')
  fail=false;await x.click('更新成績');expect(x.el.textContent).toContain('課程已公布總分：-2')
 }finally{await x.close()}
})
for(const status of [401,404,500,429,503])test(`[009-ROW4] ${status} clears or hides private scores`,async()=>{
 let fail=false
 const x=await mounted(async url=>url.endsWith('/account')?Response.json(home):fail?Response.json({message:'請重試',code:'ERROR'},{status}):Response.json(detail(3)))
 try{fail=true;await x.click('更新成績');expect(x.el.textContent).not.toContain('課程已公布總分：3');if(status===401)expect(x.el.textContent).toContain('用 Google 帳號登入');if(status===404)expect(x.el.textContent).toContain('我的課程')}
 finally{await x.close()}
})
test('[009-ROW4] returning while refresh is pending prevents stale response from reopening course',async()=>{
 let hold=false,resolve!:(value:Response)=>void
 const x=await mounted(async url=>url.endsWith('/account')?Response.json(home):hold?new Promise<Response>(r=>{resolve=r}):Response.json(detail(3)))
 try{
  hold=true;await act(async()=>{[...x.el.querySelectorAll('button')].find(b=>b.textContent==='更新成績')!.click()})
  expect(x.el.textContent).toContain('正在載入成績');expect([...x.el.querySelectorAll('button')].find(b=>b.textContent==='更新成績')!.disabled).toBe(true)
  await x.click('← 我的課程');await act(async()=>resolve(Response.json(detail(99))))
  expect(x.el.textContent).not.toContain('課程已公布總分：99');expect(x.el.textContent).toContain('我的課程')
 }finally{await x.close()}
})

test('[009-ROW4] changing role invalidates a pending student course response',async()=>{
 let hold=false,resolve!:(value:Response)=>void
 const x=await mounted(async url=>url.endsWith('/teacher/account')?Response.json({uid:'t',admin:false,teacher:true,courses:[]}):url.endsWith('/account')?Response.json(home):hold?new Promise<Response>(r=>{resolve=r}):Response.json(detail(3)))
 try{
  hold=true;await act(async()=>{[...x.el.querySelectorAll('button')].find(b=>b.textContent==='更新成績')!.click()})
  await act(async()=>x.root.render(<Courses role="teacher"/>));await act(async()=>resolve(Response.json(detail(99))))
  expect(x.el.textContent).not.toContain('課程已公布總分');expect(x.el.textContent).toContain('新增課程')
 }finally{await x.close()}
})
