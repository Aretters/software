// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {Prepare} from './teacher/Prepare'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('empty name refuses locally and network retries keep the operation ID',async()=>{
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el)
 const bodies:any[]=[]
 vi.stubGlobal('fetch',vi.fn(async(path:string,options?:RequestInit)=>{
  if(path==='/teacher/session')return Response.json({teacher:{id:'t',displayName:'老師',username:'alice'}})
  if(path==='/teacher/activities'&&options?.method==='POST'){
   bodies.push(JSON.parse(String(options.body)))
   if(bodies.length===1)throw new Error('Failed to fetch')
   return Response.json({activityId:'activity',activityCode:'123456',name:bodies[1].name,phase:'prepare'})
  }
  if(path.endsWith('/view'))return Response.json({phase:'prepare',questions:[]})
  return Response.json({activities:[]})
 }))
 try{
  await act(async()=>root.render(<Prepare/>))
  let form=el.querySelector('form')!
  await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  expect(bodies).toHaveLength(0);expect(el.textContent).toContain('1 至 80')
  ;(form.elements.namedItem('name') as HTMLInputElement).value='<課堂>'
  await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  expect(el.textContent).not.toContain('123456')
  await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  expect(bodies[0].requestId).toBe(bodies[1].requestId)
  expect(el.textContent).toContain('123456');expect(el.textContent).toContain('<課堂>')
 }finally{await act(async()=>root.unmount());el.remove();vi.unstubAllGlobals();history.replaceState(null,'','/')}
})
