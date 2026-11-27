// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,test,vi} from 'vitest'
import {CourseWorkspace} from './courses/CourseWorkspace'
import {Courses} from './courses/Courses'
import {deferred} from '../../../tests/fixtures/ui-alignment'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('course cards distinguish owner, assistant and group without extra reads',async()=>{
  const el=document.createElement('div'),root=createRoot(el),open=vi.fn()
  try{
    await act(async()=>root.render(<CourseWorkspace courses={[{id:'c1',name:'自然課',detail:'授課',code:'ABCDEFGH23'},{id:'c2',name:'數學課',detail:'助教'},{id:'c3',name:'英文課',detail:'甲組'}]} onOpen={open}/>))
    expect(el.querySelectorAll('article')).toHaveLength(3)
    expect(el.textContent).toContain('助教')
    await act(async()=>el.querySelector('button')!.click());expect(open).toHaveBeenCalledWith('c1')
    await act(async()=>root.render(<CourseWorkspace courses={[]} onOpen={open}/>))
    expect(el.textContent).toContain('還沒有課程')
  }finally{await act(async()=>root.unmount())}
})
test('admin without teacher cannot create courses; split forms retain validation and drafts',async()=>{
  const el=document.createElement('div'),root=createRoot(el),fetch=vi.fn(async()=>Response.json({uid:'admin',admin:true,teacher:false,courses:[]}));vi.stubGlobal('fetch',fetch)
  try{
    await act(async()=>root.render(<Courses role="teacher" screen="create-course"/>))
    expect(el.querySelector('[data-course-panel="create-course"] form')).toBeNull()
    expect(el.querySelector('[data-course-panel="admin"]')?.hasAttribute('hidden')).toBe(true)
    expect(el.querySelector('input[readonly]')?.getAttribute('value')).toBe('admin')
    await act(async()=>root.render(<Courses role="teacher" screen="account"/>))
    expect(fetch).toHaveBeenCalledTimes(1)
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
test('same-owner cold course GET is reused; late response cannot reopen account',async()=>{
  const pending=deferred<Response>(),el=document.createElement('div'),root=createRoot(el)
  const fetch=vi.fn(async(url:string)=>url.includes('/courses/')?pending.promise:Response.json({uid:'s1',groups:[]}));vi.stubGlobal('fetch',fetch)
  try{
    await act(async()=>root.render(<Courses role="student" screen="course" courseId="c1"/>))
    await act(async()=>root.render(<Courses role="student" screen="account"/>))
    await act(async()=>root.render(<Courses role="student" screen="course" courseId="c1"/>))
    await act(async()=>root.render(<Courses role="student" screen="account"/>))
    await act(async()=>pending.resolve(Response.json({course:{id:'c1',name:'自然課',code:'ABCDEFGH23'},role:'student',activities:[],leaderboard:[]})))
    expect(el.querySelector('[data-course-panel="account"]')?.hasAttribute('hidden')).toBe(false)
    expect(fetch.mock.calls.filter(([url])=>url.includes('/courses/'))).toHaveLength(1)
    await act(async()=>root.render(<Courses role="student" screen="course" courseId="c1"/>))
    expect(fetch.mock.calls.filter(([url])=>url.includes('/courses/'))).toHaveLength(1)
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
