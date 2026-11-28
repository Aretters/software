// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {Courses,accountMenu} from './courses/Courses'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true

// 010 put 我的課程 and 我的帳號 in the top menu; the course page no longer repeats them in a second button row,
// and its own actions (新增課程, 管理工具, 加入小組, 建立小組) move to the top menu, shown only to accounts that may use them.

test('the top menu offers each course action only to accounts with that right',()=>{
  expect(accountMenu('teacher')).toEqual([])
  expect(accountMenu('teacher',{teacher:false,admin:false})).toEqual([])
  expect(accountMenu('teacher',{teacher:true,admin:false})).toEqual(['create-course'])
  expect(accountMenu('teacher',{teacher:true,admin:true})).toEqual(['create-course','admin'])
  expect(accountMenu('student',{})).toEqual(['join','create-team'])
})

test('the course page has no duplicate destination row and reports the account to the top menu',async()=>{
  const el=document.createElement('div'),root=createRoot(el),reported:unknown[]=[]
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({uid:'sub-t',displayName:'老師',admin:true,teacher:true,courses:[{courseId:'c1',name:'計算機概論',code:'YDBRZKE75T',role:'owner'}]})))
  try{
    await act(async()=>root.render(<Courses role="teacher" onAccount={(role,home)=>reported.push([role,home?.teacher,home?.admin])}/>))
    expect(el.querySelector('nav[aria-label="課程目的地"]')).toBeNull()
    expect([...el.querySelectorAll('button')].map(b=>b.textContent)).not.toContain('我的帳號')
    expect(el.textContent).toContain('計算機概論 · 授課 · 進入課程')
    expect(reported.at(-1)).toEqual(['teacher',true,true])
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})

test('signing out of Google clears the course actions from the top menu',async()=>{
  const el=document.createElement('div'),root=createRoot(el),reported:unknown[]=[]
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({code:'ACCOUNT_LOGIN_REQUIRED',message:'請先用 Google 帳號登入'},{status:401})))
  try{
    await act(async()=>root.render(<Courses role="student" onAccount={(role,home)=>reported.push([role,home])}/>))
    expect(reported.at(-1)).toEqual(['student',undefined])
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})

test('刪除課程 sits beside the course code for the owner only, not inside 小組管理',async()=>{
  for(const role of ['owner','ta'] as const){
    const el=document.createElement('div'),root=createRoot(el)
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('/teacher/courses/c1')
      ?Response.json({course:{id:'c1',name:'自然課',code:'ABCDEFGH23'},role,activities:[],leaderboard:[],groups:[],staff:[]})
      :Response.json({uid:'sub-t',displayName:'老師',admin:false,teacher:true,courses:[{courseId:'c1',name:'自然課',code:'ABCDEFGH23',role}]})))
    try{
      await act(async()=>root.render(<Courses role="teacher" screen="course" courseId="c1"/>))
      const remove=[...el.querySelectorAll('button')].find(b=>b.textContent==='刪除課程')
      if(role==='ta'){expect(remove).toBeUndefined();continue}
      expect(remove).toBeTruthy()
      expect(remove!.closest('[data-course-panel]')).toBeNull()
      expect(el.querySelector('[data-course-panel="password"]')?.textContent).not.toContain('刪除課程')
    }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
  }
})
