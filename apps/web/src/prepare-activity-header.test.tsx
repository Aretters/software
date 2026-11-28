// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,expect,test,vi} from 'vitest'
import {Prepare} from './teacher/Prepare'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true

// The activity page had a stray 登出 (sign-out belongs to 我的帳號) and kept 開始活動 inside 活動設定, only once
// questions existed. 開始活動 now sits in the activity header on every tab, disabled with a hint until there are questions.
const host=document.createElement('div');document.body.append(host)
let root=createRoot(host)
afterEach(async()=>{await act(async()=>root.unmount());root=createRoot(host);vi.unstubAllGlobals();window.history.replaceState(null,'','/')})
const button=(text:string)=>[...host.querySelectorAll('button')].find(b=>b.textContent===text)

async function open(view:{questions:string[];viewerRole?:string;phase?:string;rulesVersion?:string;rulesEdition?:number}){
  const posts:string[]=[]
  window.history.replaceState(null,'','/teacher?activity=a1')
  vi.stubGlobal('fetch',vi.fn(async(url:string,o?:RequestInit)=>{
    if(o?.method==='POST'){posts.push(url);return Response.json({})}
    if(url==='/teacher/session')return Response.json({teacher:{id:'t',displayName:'老師',username:'google_t'}})
    if(url==='/teacher/activities')return Response.json({activities:[{activityId:'a1',activityCode:'123456',name:'第一堂',phase:'prepare',courseId:'c1'}]})
    if(url.endsWith('/view'))return Response.json({phase:'prepare',groups:[],...view})
    return Response.json({items:[],batches:[],questions:[],rows:[]})
  }))
  await act(async()=>root.render(<Prepare/>))
  return posts
}

test('the activity page has no 登出; 開始活動 is in the header even on the 題目與計分 tab',async()=>{
  const posts=await open({questions:['1','2']})
  expect(button('登出')).toBeUndefined()
  await act(async()=>host.querySelector<HTMLButtonElement>('[data-work="questions"]')!.click())
  expect(host.querySelector('[data-work-panel="questions"]')?.hasAttribute('hidden')).toBe(false)
  expect(host.querySelector('[data-work-panel="settings"] .start-activity-action')).toBeNull()
  const start=button('開始活動')!
  expect(start.closest('.activity-heading')).not.toBeNull()
  expect(start.disabled).toBe(false)
  await act(async()=>start.click())
  expect(posts).toContain('/teacher/activities/a1/start')
})

test('without questions 開始活動 is disabled and says where to add them',async()=>{
  await open({questions:[]})
  const start=button('開始活動')!
  expect(start.disabled).toBe(true)
  expect(host.querySelector('#start-activity-hint')?.textContent).toContain('題目與計分')
  expect(host.querySelectorAll('.start-activity-action')).toHaveLength(1)
})

test('assistants see no 開始活動',async()=>{
  await open({questions:['1'],viewerRole:'assistant'})
  expect(button('開始活動')).toBeUndefined()
})

test('while answering, 結束活動 sits in the row between 返回課程 and 刪除活動; 參考答案 is in 更多工具',async()=>{
  const posts=await open({phase:'answer',questions:['1'],rulesVersion:'classroom-v1',rulesEdition:2})
  const row=host.querySelector('.activity-actions')!
  expect([...row.querySelectorAll('button')].map(b=>b.textContent)).toEqual(['返回課程','結束活動','刪除活動'])
  expect(host.querySelector('[data-work-panel="monitor"]')?.textContent).not.toContain('參考答案')
  expect(host.querySelector('[data-work-panel="monitor"]')?.textContent).not.toContain('結束活動')
  await act(async()=>host.querySelector<HTMLButtonElement>('[data-work="tools"]')!.click())
  expect([...host.querySelectorAll('[data-work-panel="tools"] h3')].map(h=>h.textContent)).toContain('參考答案')
  // Ending still asks first, in place under the row.
  await act(async()=>button('結束活動')!.click())
  expect(row.querySelector('[role=alertdialog]')?.textContent).toContain('結束「第一堂」整場活動？')
  await act(async()=>button('確認結束')!.click())
  expect(posts).toContain('/teacher/activities/a1/end')
})
