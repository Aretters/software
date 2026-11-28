// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,expect,test,vi} from 'vitest'
import {Prepare} from './teacher/Prepare'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true

// 活動管理 left the top menu: course activities are entered from 我的課程, so the activity page returns to its course.
const host=document.createElement('div');document.body.append(host)
let root=createRoot(host)
afterEach(async()=>{await act(async()=>root.unmount());root=createRoot(host);vi.unstubAllGlobals();window.history.replaceState(null,'','/')})

async function open(courseId:string|null){
  window.history.replaceState(null,'','/teacher?activity=a1')
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
    if(url==='/teacher/session')return Response.json({teacher:{id:'t',displayName:'老師',username:'google_t'}})
    if(url==='/teacher/activities')return Response.json({activities:[{activityId:'a1',activityCode:'123456',name:'第一堂',phase:'prepare',courseId}]})
    if(url.endsWith('/view'))return Response.json({phase:'prepare',questions:[]})
    return Response.json({})
  }))
  await act(async()=>root.render(<Prepare/>))
}

test('a course activity offers 返回課程, which opens that course page',async()=>{
  await open('c1')
  const moves:string[]=[];const track=()=>moves.push(window.location.pathname+window.location.search)
  window.addEventListener('workspace-location',track)
  try{
    const back=[...host.querySelectorAll('button')].find(b=>b.textContent==='返回課程')!
    expect(back).toBeTruthy()
    await act(async()=>back.click())
    expect(moves.at(-1)).toBe('/teacher?courses=1&screen=course&courseId=c1')
  }finally{window.removeEventListener('workspace-location',track)}
})

test('a standalone activity still returns to the activity list',async()=>{
  await open(null)
  const back=[...host.querySelectorAll('button')].find(b=>b.textContent==='返回我的活動')!
  expect(back).toBeTruthy()
  await act(async()=>back.click())
  expect(window.location.search).toBe('')
  expect(host.textContent).toContain('第一堂 · 123456')
})
