// @vitest-environment jsdom
import React,{act} from 'react'
import type {Root} from 'react-dom/client'
import {expect,test,vi} from 'vitest'
import {input} from '../../../tests/fixtures/enhancements/dom'
const capture=vi.hoisted(()=>({root:undefined as Root|undefined}))
vi.mock('react-dom/client',async original=>{const actual=await original<typeof import('react-dom/client')>();return {...actual,createRoot:(...args:Parameters<typeof actual.createRoot>)=>{capture.root=actual.createRoot(...args);return capture.root}}})
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('actual entry keeps account/course navigation and popstate without extra account reads',async()=>{
 const el=document.createElement('div');el.id='root';document.body.append(el)
 window.history.replaceState(null,'','/student?courses=1&screen=account')
 const fetch=vi.fn(async()=>Response.json({uid:'student-sub',displayName:'學生',groups:[]}));vi.stubGlobal('fetch',fetch)
 try{
  await act(async()=>{await import('./main')})
  expect(el.querySelector('[data-course-panel="account"]')?.hasAttribute('hidden')).toBe(false)
  // 010: course actions are in the top menu once; the course page has no second destination row.
  expect([...el.querySelectorAll('nav a')].map(a=>a.textContent)).toEqual(['首頁','我的課程','加入小組','建立小組','歷史紀錄'])
  expect(el.querySelector('nav[aria-label="課程目的地"]')).toBeNull()
  const home=el.querySelector<HTMLAnchorElement>('nav a[href="/student?courses=1"]')!
  await act(async()=>home.click());expect(window.location.search).toBe('?courses=1')
  expect(el.querySelector('[data-course-panel="home"]')?.hasAttribute('hidden')).toBe(false)
  await act(async()=>{window.history.replaceState(null,'','/student?courses=1&screen=create-team');window.dispatchEvent(new PopStateEvent('popstate'))})
  expect(el.querySelector('[data-course-panel="create-team"]')?.hasAttribute('hidden')).toBe(false)
  expect(el.querySelector('[data-course-panel="join"]')?.hasAttribute('inert')).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(1)
  await input(el.querySelector<HTMLInputElement>('[data-course-panel="create-team"] input')!,'ABCDEFGH23')
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(false)
  await act(async()=>el.querySelector<HTMLAnchorElement>('nav a[href="/student?history=1"]')!.click())
  expect(confirm).toHaveBeenCalled();expect(window.location.search).toContain('screen=create-team')
  expect(window.dispatchEvent(new CustomEvent('workspace-before-navigation',{detail:'/student?history=1',cancelable:true}))).toBe(false)
  confirm.mockRestore()
  await act(async()=>{window.history.replaceState(null,'','/student?courses=1&screen=invalid');window.dispatchEvent(new PopStateEvent('popstate'))})
  expect(window.location.search).toBe('?courses=1');expect(el.querySelector('[role="alert"]')?.textContent).toContain('目的地無效')
 }finally{await act(async()=>capture.root?.unmount());el.remove();window.history.replaceState(null,'','/');vi.restoreAllMocks();vi.unstubAllGlobals()}
})
