// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {QuestionAnswer} from './student/QuestionAnswer'
import {DeleteActivity} from './teacher/DeleteActivity'
import {draftKey,saveDraft} from './api/draft-store'
import type {View,Unit} from './api/useActivityView'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
const questions=[{questionNo:'1（1）',unitId:'1',ordinal:0,kind:'multiple-choice',content:'選出水果',revision:0,options:[{optionId:'a',text:'蘋果'},{optionId:'b',text:'石頭'},{optionId:'c',text:'香蕉'}]},{questionNo:'1（2）',unitId:'1',ordinal:1,kind:'short',content:'說明原因',revision:0,options:[]}]
const unit:Unit={id:'1',kind:'group',ordinal:0,status:'open',revision:1,openedAt:0,priorityUntil:0,eligible:true,questionNos:questions.map(q=>q.questionNo)}
const view=(extra:Partial<Unit>={}):View=>({phase:'answer',mode:'scoring-priority',rulesVersion:'classroom-v1',rulesEdition:2,openingMode:'sequential',questions:questions.map(q=>q.questionNo),submissions:[],units:[{...unit,...extra}]})
const submit=async(el:HTMLElement)=>act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))

test('edition 2: one wager for the whole group, multiple-choice checkboxes, the same wager sent for every member',async()=>{
  const el=document.createElement('div'),root=createRoot(el),key=draftKey('activity','group','generation','1','1（1）:0|1（2）:0'),mutations:{answers:{wager:number;optionIds?:string[]}[]}[]=[]
  sessionStorage.clear();saveDraft(sessionStorage,key,{version:1,requestId:'00000000-0000-4000-8000-000000000001',answers:{'1（1）':{optionIds:['c','a'],wager:2},'1（2）':{answerText:'因為能吃'}}})
  vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{if(options?.method==='POST'){mutations.push(JSON.parse(String(options.body)));return Response.json({accepted:true})}return Response.json(url.endsWith('/view')?view():{items:questions,nextCursor:null})}))
  try{
    await act(async()=>root.render(<QuestionAnswer id="activity" view={view({deadlineAt:Date.now()+60000})} groupId="group" generation="generation"/>))
    expect(el.querySelectorAll('select')).toHaveLength(1)
    expect(el.textContent).toContain('本題組下注')
    expect(el.textContent).toContain('本題剩餘')
    expect(el.querySelectorAll('input[type=checkbox]')).toHaveLength(3)
    await submit(el)
    expect(mutations).toHaveLength(1)
    expect(mutations[0].answers.map(a=>a.wager)).toEqual([2,2])
    expect(mutations[0].answers[0].optionIds).toEqual(['c','a'])
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals();sessionStorage.clear()}
})

test('edition 2: a unit without wagering hides the wager and sends zero',async()=>{
  const el=document.createElement('div'),root=createRoot(el),key=draftKey('activity','group','generation','1','1（1）:0|1（2）:0'),mutations:{answers:{wager:number}[]}[]=[]
  sessionStorage.clear();saveDraft(sessionStorage,key,{version:1,requestId:'00000000-0000-4000-8000-000000000002',answers:{'1（1）':{optionIds:['a']},'1（2）':{answerText:'x'}}})
  vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{if(options?.method==='POST'){mutations.push(JSON.parse(String(options.body)));return Response.json({accepted:true})}return Response.json(url.endsWith('/view')?view({wagerEnabled:false}):{items:questions,nextCursor:null})}))
  try{
    await act(async()=>root.render(<QuestionAnswer id="activity" view={view({wagerEnabled:false})} groupId="group" generation="generation"/>))
    expect(el.querySelectorAll('select')).toHaveLength(0)
    expect(el.textContent).toContain('本題不押注')
    await submit(el)
    expect(mutations[0].answers.map(a=>a.wager)).toEqual([0,0])
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals();sessionStorage.clear()}
})

test('deleting an activity opens a confirmation window; cancel keeps it and sends nothing (OpenSpec parity)',async()=>{
  const el=document.createElement('div'),root=createRoot(el),calls:RequestInit[]=[]
  document.body.append(el)
  let deleted=false
  vi.stubGlobal('fetch',vi.fn(async(_url:string,options?:RequestInit)=>{calls.push(options!);return Response.json({deleted:true})}))
  try{
    await act(async()=>root.render(<DeleteActivity id="a1" name="自然課" onDeleted={()=>{deleted=true}}/>))
    await act(async()=>(el.querySelector('button') as HTMLButtonElement).click())
    const dialog=el.querySelector('[role=alertdialog]')!
    expect(dialog.textContent).toContain('刪除搶答活動「自然課」？')
    expect(el.querySelector('input')).toBeNull()
    const [cancel,confirm]=[...dialog.querySelectorAll('button')] as HTMLButtonElement[]
    expect(document.activeElement).toBe(cancel)
    expect(confirm.textContent).toBe('確認刪除')
    await act(async()=>cancel.click())
    expect(el.querySelector('[role=alertdialog]')).toBeNull()
    expect(calls).toHaveLength(0)
    await act(async()=>(el.querySelector('button') as HTMLButtonElement).click())
    await act(async()=>el.querySelector('[role=alertdialog]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})))
    expect(el.querySelector('[role=alertdialog]')).toBeNull()
    await act(async()=>(el.querySelector('button') as HTMLButtonElement).click())
    await act(async()=>([...el.querySelectorAll('[role=alertdialog] button')] as HTMLButtonElement[])[1].click())
    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe('DELETE')
    expect(JSON.parse(String(calls[0].body)).confirmed).toBe(true)
    expect(deleted).toBe(true)
  }finally{await act(async()=>root.unmount());el.remove();vi.unstubAllGlobals()}
})
