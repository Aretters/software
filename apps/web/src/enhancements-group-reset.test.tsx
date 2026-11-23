// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {GroupPasswordReset} from './teacher/GroupPasswordReset'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
function input(el:HTMLInputElement,value:string){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))}
test('reset requires explicit revocation confirmation, retries lost response with the same intent and clears secret on success',async()=>{
  const el=document.createElement('div'),root=createRoot(el),calls:{requestId:string;newPassword:string;expectedCredentialRevision:number}[]=[]
  vi.stubGlobal('fetch',vi.fn(async(_url:string,options:RequestInit)=>{calls.push(JSON.parse(String(options.body)));if(calls.length===1)throw Error('offline');return Response.json({credentialRevision:2})}))
  const send=()=>act(async()=>{el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
  try{
    await act(async()=>root.render(<GroupPasswordReset id="activity" groups={[{id:'group',name:'A',submissions:[],credentialRevision:1}]}/>))
    await act(async()=>input(el.querySelector('input[type=password]')!,'test-password'))
    await send();expect(calls).toHaveLength(0);expect(el.textContent).toContain('確認')
    await act(async()=>(el.querySelector('input[type=checkbox]') as HTMLInputElement).click())
    await send();expect(el.textContent).toContain('offline');expect((el.querySelector('input[type=password]') as HTMLInputElement).value).toBe('test-password')
    await send();expect(calls).toHaveLength(2);expect(calls[1]).toEqual(calls[0]);expect(calls[0].expectedCredentialRevision).toBe(1)
    expect((el.querySelector('input[type=password]') as HTMLInputElement).value).toBe('');expect(el.textContent).toContain('原答案與成績保留')
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
