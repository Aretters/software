// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {QuestionEditor} from './teacher/QuestionEditor'
import type {View} from './api/useActivityView'
import {dom,input,select,submit,deferred} from '../../../tests/fixtures/enhancements/dom'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
const view:View={phase:'prepare',questions:['1'],activityRevision:0}
test('editor preserves input on 403 and retries same intent; reference saves never mutate scores or Sheets',async()=>{
  const el=document.createElement('div'),root=createRoot(el),bodies:Record<string,unknown>[]=[],paths:string[]=[]
  let deny=true
  vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{if(options?.method){paths.push(url);bodies.push(JSON.parse(String(options.body)));return Response.json(deny?{message:'沒有權限'}:{questionNo:'1',revision:1},{status:deny?403:200})}return Response.json({items:[{questionNo:'1',unitId:'1',ordinal:0,content:'既有題目',kind:'short',revision:0,options:[],referenceAnswer:'參考'}],nextCursor:null})}))
  try{await act(async()=>root.render(<QuestionEditor id="activity" view={view}/>));await act(async()=>el.querySelector('button')!.click());await act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));expect(el.textContent).toContain('沒有權限');expect(el.querySelector('textarea')?.value).toBe('既有題目');deny=false;await act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));expect(bodies[0].requestId).toBe(bodies[1].requestId);await act(async()=>root.render(<QuestionEditor id="activity" view={{...view,phase:'results'}} referenceOnly/>));await act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));expect(paths.at(-1)).toContain('/reference');expect(bodies.at(-1)).not.toHaveProperty('status');expect(paths.some(p=>p.includes('export'))).toBe(false)}finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})

test('editor shows loading/empty, enforces code-point limits and unique key, and accepts the exact limits once',async()=>{
 const f=dom(),loading=deferred<Response>(),saved=deferred<Response>(),writes:Record<string,unknown>[]=[]
 vi.stubGlobal('fetch',vi.fn(async(_url:string,options?:RequestInit)=>{if(options?.method){writes.push(JSON.parse(String(options.body)));return saved.promise}if(!writes.length)return loading.promise;return Response.json({items:[],nextCursor:null})}))
 try{
  await f.render(<QuestionEditor id="a" view={{phase:'prepare',questions:[],activityRevision:0}}/>);expect(f.el.querySelector('[role=status]')?.textContent).toContain('載入題目')
  await act(async()=>loading.resolve(Response.json({items:[],nextCursor:null})));expect(f.el.textContent).toContain('尚無完整題目')
  const [content,reference]=Array.from(f.el.querySelectorAll('textarea'))
  await input(content,'題'.repeat(2001));await submit(f.el.querySelector('form')!);expect(writes).toHaveLength(0)
  await input(content,'題'.repeat(2000));await input(reference,'參'.repeat(2001));await submit(f.el.querySelector('form')!);expect(writes).toHaveLength(0)
  await input(reference,'參'.repeat(2000));await select(f.el.querySelector('select')!,'single-choice');await submit(f.el.querySelector('form')!);expect(f.el.textContent).toContain('唯一正解');expect(writes).toHaveLength(0)
  const options=f.el.querySelectorAll('textarea')[1]
  await input(options,'同\n同');await submit(f.el.querySelector('form')!);expect(writes).toHaveLength(0)
  await input(options,'選'.repeat(201)+'\n乙');await submit(f.el.querySelector('form')!);expect(writes).toHaveLength(0)
  await input(options,'選'.repeat(200)+'\n乙');await select(f.el.querySelectorAll('select')[1],'0')
  await submit(f.el.querySelector('form')!);expect(writes).toHaveLength(1);expect(f.el.querySelector('form button')?.hasAttribute('disabled')).toBe(true)
  expect(writes[0]).toMatchObject({content:'題'.repeat(2000),referenceAnswer:'參'.repeat(2000)});expect(writes[0].correctOptionId).toBeTruthy()
  await act(async()=>saved.resolve(Response.json({questionNo:'1',revision:1},{status:201})));expect(f.el.textContent).toContain('題目已保存')
 }finally{await f.close();vi.unstubAllGlobals()}
})
test('a single-choice without a unique correct option is rejected locally',async()=>{
  const el=document.createElement('div'),root=createRoot(el),calls:object[]=[]
  vi.stubGlobal('fetch',vi.fn(async(_url:string,options?:RequestInit)=>{if(options?.method)calls.push(options);return Response.json({items:[{questionNo:'1',unitId:'1',ordinal:0,content:'題目',kind:'single-choice',revision:0,options:[{optionId:'a',text:'同一個'},{optionId:'b',text:'同一個'}],correctOptionId:null}],nextCursor:null})}))
  try{await act(async()=>root.render(<QuestionEditor id="activity" view={view}/>));await act(async()=>el.querySelector('button')!.click());await act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));expect(el.textContent).toContain('不同選項');expect(calls).toHaveLength(0)}finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
