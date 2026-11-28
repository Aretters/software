// @vitest-environment jsdom
import React,{act} from 'react'
import type {Root} from 'react-dom/client'
import {expect,test,vi} from 'vitest'
import {input} from '../../../tests/fixtures/enhancements/dom'
const capture=vi.hoisted(()=>({root:undefined as Root|undefined}))
vi.mock('react-dom/client',async original=>{const actual=await original<typeof import('react-dom/client')>();return {...actual,createRoot:(...args:Parameters<typeof actual.createRoot>)=>{capture.root=actual.createRoot(...args);return capture.root}}})
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true

// The 010 leave warning used to stay on after the first keystroke, so students who had already joined a group
// were still asked "有尚未送出的內容" when going to 首頁 or 歷史紀錄. It now asks only while a field still holds unsent input.
test('the leave warning appears only while a field still holds unsent input',async()=>{
 const el=document.createElement('div');el.id='root';document.body.append(el)
 window.history.replaceState(null,'','/student?courses=1')
 vi.stubGlobal('fetch',vi.fn(async(url:string,o?:RequestInit)=>o?.method==='POST'?Response.json({courseId:'c1',groupId:'g1',groupName:'甲組',membershipId:'m1'})
  :url.endsWith('/student/courses/c1')?Response.json({course:{id:'c1',name:'自然課',code:'ABCDEFGH23'},role:'student',myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[],leaderboard:null})
  :Response.json({uid:'s',displayName:'學生',groups:[]})))
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false)
 const go=async(label:string)=>act(async()=>[...el.querySelectorAll<HTMLAnchorElement>('nav a')].find(a=>a.textContent===label)!.click())
 const fields=(panel:string)=>[...el.querySelectorAll<HTMLInputElement>(`[data-course-panel="${panel}"] form input`)]
 try{
  await act(async()=>{await import('./main')})
  // Joining successfully clears the form: nothing is unsent.
  await go('加入小組')
  const [code,name,password]=fields('join')
  await input(code,'ABCDEFGH23');await input(name,'甲組');await input(password,'password123')
  await act(async()=>code.form!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  await go('首頁')
  expect(confirm).not.toHaveBeenCalled();expect(window.location.pathname).toBe('/')
  // Typing and then deleting it again leaves nothing unsent.
  window.history.replaceState(null,'','/student?courses=1');await act(async()=>window.dispatchEvent(new PopStateEvent('popstate')))
  await go('建立小組')
  const [team]=fields('create-team')
  await input(team,'ABC');await input(team,'')
  await go('歷史紀錄')
  expect(confirm).not.toHaveBeenCalled();expect(window.location.search).toBe('?history=1')
  // A half-filled form still asks before leaving, and staying keeps the input.
  window.history.replaceState(null,'','/student?courses=1&screen=create-team');await act(async()=>window.dispatchEvent(new PopStateEvent('popstate')))
  const [again]=fields('create-team')
  await input(again,'ABCDEFGH23')
  await go('歷史紀錄')
  expect(confirm).toHaveBeenCalledTimes(1);expect(window.location.search).toContain('screen=create-team');expect(again.value).toBe('ABCDEFGH23')
 }finally{await act(async()=>capture.root?.unmount());el.remove();window.history.replaceState(null,'','/');vi.restoreAllMocks();vi.unstubAllGlobals()}
})
