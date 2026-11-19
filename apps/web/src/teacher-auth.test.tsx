// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {Prepare} from './teacher/Prepare'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('teacher registration returns to login, preserves username and clears passwords',async()=>{
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el)
 const fetcher=vi.fn(async(path:string)=>path==='/teacher/session'?Response.json({message:'請登入'},{status:401}):Response.json({message:'註冊成功，請登入'},{status:201}))
 vi.stubGlobal('fetch',fetcher)
 try{
  await act(async()=>root.render(<Prepare/>))
  await act(async()=>{Array.from(el.querySelectorAll('button')).find(b=>b.textContent==='建立帳號')!.click()})
  const form=el.querySelector('form')!
  for(const [key,value] of Object.entries({displayName:'老師',username:'Alice',password:'test-password',confirmPassword:'test-password'}))(form.elements.namedItem(key) as HTMLInputElement).value=value
  await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  expect(el.textContent).toContain('註冊成功')
  expect((el.querySelector('[name=username]') as HTMLInputElement).value).toBe('Alice')
  expect((el.querySelector('[name=password]') as HTMLInputElement).value).toBe('')
  expect(fetcher.mock.calls.some(c=>c[0]==='/teacher/register')).toBe(true)
 }finally{await act(async()=>root.unmount());el.remove();vi.unstubAllGlobals()}
})

test('invalid registration stays on form and sends no registration request',async()=>{
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el)
 const fetcher=vi.fn(async()=>Response.json({message:'請登入'},{status:401}));vi.stubGlobal('fetch',fetcher)
 try{
  await act(async()=>root.render(<Prepare/>))
  await act(async()=>{Array.from(el.querySelectorAll('button')).find(b=>b.textContent==='建立帳號')!.click()})
  await act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  expect(el.querySelector('[role=alert]')?.textContent).toContain('帳號需')
  expect(fetcher.mock.calls).toHaveLength(1)
 }finally{await act(async()=>root.unmount());el.remove();vi.unstubAllGlobals()}
})
