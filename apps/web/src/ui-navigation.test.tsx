// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,test,vi} from 'vitest'
import {WorkspaceShell} from './navigation/WorkspaceShell'
import {verifiedContext} from '../../../tests/fixtures/ui-alignment'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('navigation exposes only supplied verified destinations and never fetches',async()=>{
  const el=document.createElement('div'),root=createRoot(el),navigate=vi.fn(),fetch=vi.fn();vi.stubGlobal('fetch',fetch)
  try{
    await act(async()=>root.render(<WorkspaceShell title="我的課程" items={[{id:'home',label:'我的課程',href:'/student?courses=1'}]} current="home" onNavigate={navigate}><p>課程內容</p></WorkspaceShell>))
    expect(el.textContent).toContain('我的課程');expect(el.textContent).not.toContain('管理員')
    const menu=el.querySelector<HTMLButtonElement>('[aria-label="開啟目錄"]')!
    await act(async()=>menu.click())
    await act(async()=>el.querySelector<HTMLAnchorElement>('nav a')!.click())
    expect(navigate).toHaveBeenCalledWith('/student?courses=1');expect(fetch).not.toHaveBeenCalled()
    expect(el.querySelector('[aria-expanded="true"]')).toBeNull()
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
test('URL role and group claims cannot create a verified identity',()=>{
  expect(verifiedContext('student',{role:'teacher',authKind:'google',groupId:'other'})).toEqual({role:'student',authKind:'anonymous'})
  expect(verifiedContext('student')).not.toHaveProperty('groupId')
  expect(verifiedContext('teacher',{role:'teacher',authKind:'legacy-teacher'}).rulesEdition).toBeUndefined()
})
