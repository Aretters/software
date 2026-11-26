// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {Prepare} from './teacher/Prepare'

test.each([false,true])('new policy UI has no opt-in; preserves historical pending payload (%s)',async historical=>{
 (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
 sessionStorage.clear()
 const old={name:'原操作',requestId:'8da2560b-1be7-43eb-9c79-bc8c6fbeeb1a',rulesVersion:'classroom-v1',rulesEdition:1}
 if(historical)sessionStorage.setItem('buzzer-create-t',JSON.stringify(old))
 let sent:unknown,calls=0
 vi.stubGlobal('fetch',vi.fn(async(url:string,opts?:RequestInit)=>{
  if(url==='/teacher/session')return Response.json({teacher:{id:'t',displayName:'老師'}})
  if(opts?.method==='POST'){sent=JSON.parse(String(opts.body));calls++;return calls===2&&historical?Response.json({code:'NEW_ACTIVITY_RULES_REQUIRED',message:'新活動只支援第2版規則'},{status:400}):Response.json({code:'BUSY',message:'稍後重試'},{status:503})}
  return Response.json({activities:[]})
 }))
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host)
 try{
  await act(async()=>root.render(<Prepare/>))
  expect(host.querySelector('[name=classroom]')).toBeNull()
  expect(host.textContent).toContain('第2版')
  const form=host.querySelector('form')!;(form.elements.namedItem('name') as HTMLInputElement).value=historical?'原操作':'新操作'
  await act(async()=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
  if(historical)expect(sent).toEqual(old)
  else expect(sent).toMatchObject({name:'新操作',rulesVersion:'classroom-v1',rulesEdition:2})
  expect(host.textContent).toContain('稍後重試')
  if(historical){
   await act(async()=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
   expect(sent).toEqual(old)
   expect(host.textContent).toContain('新活動只支援第2版規則')
   const restart=Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='開始新的第2版操作')!
   expect(restart).toBeDefined()
   await act(async()=>restart.click())
   await act(async()=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
   expect(sent).toMatchObject({rulesEdition:2,rulesVersion:'classroom-v1'})
   expect((sent as {requestId:string}).requestId).not.toBe(old.requestId)
  }
 }finally{await act(async()=>root.unmount());host.remove();sessionStorage.clear();vi.unstubAllGlobals()}
})
