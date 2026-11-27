// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,test} from 'vitest'
import {WorkspaceShell} from './navigation/WorkspaceShell'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('menus are mutually exclusive; Escape restores focus and navigation focuses heading',async()=>{
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el)
 const render=(current:string)=>root.render(<WorkspaceShell title="課程" items={[{id:'home',label:'我的課程',href:'/student?courses=1'}]} current={current} account={{id:'account',label:'我的帳號',href:'/student?courses=1&screen=account'}} onNavigate={()=>{}}><p>內容</p></WorkspaceShell>)
 try{await act(async()=>render('home'));const menu=el.querySelector<HTMLButtonElement>('[aria-label="開啟目錄"]')!,account=[...el.querySelectorAll('button')].find(b=>b.textContent==='帳號')!;await act(async()=>menu.click());await act(async()=>account.click());expect(menu.getAttribute('aria-expanded')).toBe('false');expect(account.getAttribute('aria-expanded')).toBe('true');await act(async()=>account.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));expect(document.activeElement).toBe(account);await act(async()=>render('account'));expect(document.activeElement).toBe(el.querySelector('h1'));expect(el.querySelector('[role="tab"]')).toBeNull()}finally{await act(async()=>root.unmount());el.remove()}
})
