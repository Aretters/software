// @vitest-environment jsdom
import React from 'react'
import {test,expect,vi,afterEach} from 'vitest'
import {dom,click,deferred} from '../../../tests/fixtures/enhancements/dom'
import {DisplayStatus,type DisplayStatusData} from './teacher/DisplayStatus'
import {ActivityRules} from './teacher/ActivityRules'
import type {View} from './api/useActivityView'

afterEach(()=>vi.unstubAllGlobals())
const base:DisplayStatusData={enabled:true,reservationRevision:3,released:false,desiredGeneration:8,processedGeneration:7,state:'waiting',operationId:'00000000-0000-4000-8000-0000000000aa',operationStatus:'success',
 items:[{questionNo:'1（1）',desiredRevision:5,lastVerifiedRevision:4,syncState:'pending',provisional:true},{questionNo:'1（2）',desiredRevision:2,lastVerifiedRevision:2,syncState:'synced',provisional:false}]}
const button=(el:HTMLElement,text:string)=>Array.from(el.querySelectorAll('button')).find(b=>b.textContent===text)

test('desired and verified versions are shown separately; an older success is not shown as fully synced',async()=>{
 const f=dom();vi.stubGlobal('fetch',vi.fn(async()=>Response.json(base)))
 try{
  await f.render(<DisplayStatus id="a" interval={60_000}/>)
  expect(f.el.textContent).toContain('同步中（已確認第 7 版，最新第 8 版）')
  expect(f.el.textContent).toContain('期望 5／已確認 4');expect(f.el.textContent).toContain('等待同步（待確認答案）')
  expect(f.el.textContent).toContain('不是正式答案')
 }finally{await f.close()}
})

test('blocked-auth offers re-authorization; unknown offers read-only recovery and never a force unlock',async()=>{
 const f=dom()
 const state={...base,operationStatus:'unknown',items:[{...base.items[0],syncState:'blocked-unknown'},{...base.items[1],syncState:'blocked-auth'}]}
 const bodies:unknown[]=[]
 vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{if(options?.method){bodies.push([url,JSON.parse(String(options.body))]);return Response.json({status:'unknown',message:'舊寫入是否終止仍不明，保持鎖定'})}return Response.json(state)}))
 try{
  await f.render(<DisplayStatus id="a" interval={60_000}/>)
  expect(f.el.textContent).toContain('Google 授權失效：展示未同步，本地收件照常')
  expect(f.el.textContent).toContain('已停止外部寫入，待查核')
  expect(button(f.el,'重新授權 Google 試算表')).toBeTruthy()
  expect(f.el.textContent).not.toMatch(/強制|force/i)
  await click(button(f.el,'只讀查核展示寫入')!)
  expect(bodies[0]).toEqual(['/teacher/activities/a/export-recovery',{operationId:state.operationId,requestId:expect.any(String)}])
  expect(f.el.querySelector('[role=status]')?.textContent).toContain('保持鎖定')
 }finally{await f.close()}
})

test('pause uses the reservation version; a failed release is reported and the page keeps working',async()=>{
 const f=dom(),bodies:[string,unknown][]=[];let paused=false
 vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{
  if(options?.method){bodies.push([url,JSON.parse(String(options.body))]);if(url.endsWith('/pause')){paused=true;return Response.json({paused:true,draining:true})}return Response.json({code:'DISPLAY_NOT_DRAINED',message:'請先暫停即時展示並等待進行中的寫入完成'},{status:409})}
  return Response.json(paused?{...base,state:'running',items:base.items.map(i=>({...i,syncState:'disabled'}))}:base)
 }))
 try{
  await f.render(<DisplayStatus id="a" interval={60_000}/>)
  await click(button(f.el,'暫停即時展示')!)
  expect(bodies[0]).toEqual(['/teacher/activities/a/display/pause',{requestId:expect.any(String),expectedRevision:3}])
  expect(f.el.textContent).toContain('進行中的寫入完成查證後才會停止');expect(f.el.textContent).toContain('展示已暫停')
  expect(button(f.el,'暫停即時展示')).toBeUndefined()
  await click(button(f.el,'釋放試算表分頁')!)
  expect(f.el.querySelector('[role=alert]')?.textContent).toContain('請先暫停即時展示')
 }finally{await f.close()}
})

test('disabled display renders nothing; a stale response for a previous activity is ignored',async()=>{
 const f=dom(),slow=deferred<Response>()
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('/old/')?slow.promise:Response.json({...base,enabled:false})))
 try{
  await f.render(<DisplayStatus id="old" interval={60_000}/>)
  await f.render(<DisplayStatus id="new" interval={60_000}/>)
  slow.resolve(Response.json(base));await new Promise(r=>setTimeout(r,0))
  expect(f.el.textContent).toBe('')
 }finally{await f.close()}
})

test('rules page explains public display before enabling and sends the explicit choice',async()=>{
 const f=dom(),bodies:Record<string,unknown>[]=[]
 vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{
  if(options?.method){bodies.push(JSON.parse(String(options.body)));return Response.json({code:'GOOGLE_AUTH_REQUIRED',message:'請先完成 Google 試算表授權，再啟用即時展示'},{status:409})}
  if(url.includes('/rules'))return Response.json({openingMode:'sequential',priorityPolicy:'lowest-current',revision:2,publicScoresEnabled:false,liveSheetEnabled:false,previousActivityId:null,groupMappings:[]})
  return Response.json({items:[],nextCursor:null})
 }))
 try{
  await f.render(<ActivityRules id="a" view={{phase:'prepare',questions:[],activityRevision:1} as View}/>)
  const live=Array.from(f.el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')).find(i=>i.parentElement?.textContent?.includes('即時展示'))!
  expect(f.el.textContent).not.toContain('看得到試算表的人都會看到')
  await click(live)
  expect(f.el.textContent).toContain('看得到試算表的人都會看到')
  await click(button(f.el,'保存規則')!)
  expect(bodies[0]).toMatchObject({liveSheetEnabled:true,expectedRevision:2})
  expect(f.el.querySelector('[role=alert]')?.textContent).toContain('Google 試算表授權')
 }finally{await f.close()}
})
