// @vitest-environment jsdom
import React,{act} from 'react'
import type {Root} from 'react-dom/client'
import {expect,test,vi} from 'vitest'
const capture=vi.hoisted(()=>({root:undefined as Root|undefined}))
vi.mock('react-dom/client',async original=>{const actual=await original<typeof import('react-dom/client')>();return {...actual,createRoot:(...args:Parameters<typeof actual.createRoot>)=>{capture.root=actual.createRoot(...args);return capture.root}}})
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true

// Opening a course activity reloads the page; 新增課程 and 管理工具 used to vanish from the top menu there.
// The menu now comes back from this tab's storage, without any extra account request.
test('the top menu keeps 新增課程 and 管理工具 on an activity page, and the action buttons share one row',async()=>{
 const el=document.createElement('div');el.id='root';document.body.append(el)
 sessionStorage.setItem('buzzer-account-menu',JSON.stringify({role:'teacher',screens:['create-course','admin','bogus']}))
 window.history.replaceState(null,'','/teacher?activity=a1')
 const fetch=vi.fn(async(url:string)=>url==='/teacher/session'?Response.json({teacher:{id:'t',displayName:'老師',username:'google_t'}})
  :url==='/teacher/activities'?Response.json({activities:[{activityId:'a1',activityCode:'123456',name:'第一堂',phase:'prepare',courseId:'c1'}]})
  :url.endsWith('/view')?Response.json({phase:'prepare',questions:['1']}):Response.json({}))
 vi.stubGlobal('fetch',fetch)
 try{
  await act(async()=>{await import('./main')})
  expect([...el.querySelectorAll('nav a')].map(a=>a.textContent)).toEqual(['首頁','我的課程','新增課程','管理工具','歷史紀錄'])
  expect(fetch.mock.calls.some(([url])=>String(url).endsWith('/account'))).toBe(false)
  const row=el.querySelector('.activity-actions')!
  expect([...row.querySelectorAll('button')].map(b=>b.textContent)).toEqual(['返回課程','開始活動','刪除活動'])
 }finally{await act(async()=>capture.root?.unmount());el.remove();sessionStorage.clear();window.history.replaceState(null,'','/');vi.unstubAllGlobals()}
})
