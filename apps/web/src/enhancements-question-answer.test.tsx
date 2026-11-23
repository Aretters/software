// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {QuestionAnswer} from './student/QuestionAnswer'
import {draftKey,saveDraft} from './api/draft-store'
import type {View} from './api/useActivityView'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
const questions=[{questionNo:'1（1）',unitId:'1',ordinal:0,kind:'single-choice',content:'選午餐',revision:0,options:[{optionId:'a',text:'便當'},{optionId:'b',text:'麵'}]},{questionNo:'1（2）',unitId:'1',ordinal:1,kind:'short',content:'說明原因',revision:0,options:[]}]
const view:View={phase:'answer',mode:'scoring-priority',rulesVersion:'classroom-v1',openingMode:'all',questions:questions.map(q=>q.questionNo),submissions:[],units:[{id:'1',kind:'group',ordinal:0,status:'open',revision:1,openedAt:0,priorityUntil:0,eligible:true,questionNos:questions.map(q=>q.questionNo)}]}
test('mixed answers restore draft and explicit zero, reconcile first and submit one atomic batch',async()=>{
  const el=document.createElement('div'),root=createRoot(el),key=draftKey('activity','group','generation','1','1（1）:0|1（2）:0')
  sessionStorage.clear();saveDraft(sessionStorage,key,{version:1,requestId:'00000000-0000-4000-8000-000000000001',answers:{'1（1）':{optionId:'a',wager:0},'1（2）':{answerText:'因為好吃',wager:3}}})
  const mutations:object[]=[]
  vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{if(options?.method==='POST'){mutations.push(JSON.parse(String(options.body)));return Response.json({accepted:true})}return Response.json(url.endsWith('/view')?view:{items:questions,nextCursor:null})}))
  try{await act(async()=>root.render(<QuestionAnswer id="activity" view={view} groupId="group" generation="generation"/>));expect(mutations).toHaveLength(0);expect(el.textContent).toContain('便當');expect(el.querySelector('textarea')?.value).toBe('因為好吃');await act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));expect(mutations).toHaveLength(1);expect((mutations[0] as {answers:{wager:number}[]}).answers.map(a=>a.wager)).toEqual([0,3]);expect(el.textContent).toContain('本組已提交');expect(sessionStorage.getItem(key)).toBeNull()}finally{await act(async()=>root.unmount());vi.unstubAllGlobals();sessionStorage.clear()}
})
test('another login generation cannot restore private draft; missing answers do not send or silently wager zero',async()=>{
  const el=document.createElement('div'),root=createRoot(el),mutations:object[]=[]
  sessionStorage.clear();saveDraft(sessionStorage,draftKey('activity','group','old','1','1（1）:0|1（2）:0'),{version:1,requestId:'00000000-0000-4000-8000-000000000001',answers:{'1（2）':{answerText:'前一個登入草稿',wager:0}}})
  vi.stubGlobal('fetch',vi.fn(async(_url:string,options?:RequestInit)=>{if(options?.method)mutations.push(options);return Response.json({items:questions,nextCursor:null})}))
  try{await act(async()=>root.render(<QuestionAnswer id="activity" view={view} groupId="group" generation="new"/>));expect(el.querySelector('textarea')?.value).toBe('');await act(async()=>el.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));expect(el.textContent).toContain('請填完每小題');expect(mutations).toHaveLength(0)}finally{await act(async()=>root.unmount());vi.unstubAllGlobals();sessionStorage.clear()}
})
