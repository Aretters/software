// @vitest-environment jsdom
import React,{act,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,test,vi} from 'vitest'
import {TeacherWorkspace} from './teacher/TeacherWorkspace'
import {QuestionAnswer} from './student/QuestionAnswer'
import {draftKey,saveDraft} from './api/draft-store'
import type {View} from './api/useActivityView'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('first-visited panels retain draft and initialization across ten switches',async()=>{
 const el=document.createElement('div'),root=createRoot(el),mount=vi.fn(),write=vi.fn()
 function Editor(){useEffect(()=>{mount()},[]);return <form onSubmit={e=>{e.preventDefault();write()}}><input defaultValue="原草稿"/><button>儲存</button></form>}
 const render=(work:'settings'|'questions')=>root.render(<TeacherWorkspace id="a1" phase="prepare" work={work} onWork={()=>{}} settings={<p>設定</p>} questions={<Editor/>}/>)
 try{await act(async()=>render('questions'));const input=el.querySelector('input')!;input.value='未送出草稿';for(let i=0;i<10;i++)await act(async()=>render(i%2?'questions':'settings'));expect(el.querySelector('input')?.value).toBe('未送出草稿');expect(mount).toHaveBeenCalledTimes(1);expect(write).not.toHaveBeenCalled();await act(async()=>root.render(<TeacherWorkspace id="a1" phase="answer" monitor={<p>作答</p>}/>));expect(el.querySelector('input')).toBeNull()}finally{await act(async()=>root.unmount())}
})
test('student drafts stay in their original group and generation without automatic writes',async()=>{
 const el=document.createElement('div'),root=createRoot(el),requests:RequestInit[]=[]
 const view:View={phase:'answer',mode:'scoring-priority',rulesVersion:'classroom-v1',rulesEdition:2,openingMode:'all',questions:['1'],submissions:[],units:[{id:'1',kind:'single',ordinal:0,status:'open',revision:1,openedAt:0,priorityUntil:0,questionNos:['1']}]}
 const key=draftKey('a1','g1','gen1','1','1:0')
 sessionStorage.clear();saveDraft(sessionStorage,key,{version:1,requestId:'00000000-0000-4000-8000-000000000001',answers:{'1':{answerText:'甲組未送出的內容',wager:2}}})
 vi.stubGlobal('fetch',vi.fn(async(_url:string,options?:RequestInit)=>{if(options?.method)requests.push(options);return Response.json({items:[{questionNo:'1',unitId:'1',ordinal:0,kind:'short',content:'說明',revision:0,options:[]}],nextCursor:null})}))
 try{await act(async()=>root.render(<QuestionAnswer id="a1" groupId="g1" generation="gen1" view={view}/>));expect(el.querySelector('textarea')?.value).toBe('甲組未送出的內容');await act(async()=>root.render(<QuestionAnswer id="a1" groupId="g2" generation="gen2" view={view}/>));expect(el.querySelector('textarea')?.value).toBe('');expect(requests).toHaveLength(0);expect(sessionStorage.getItem(key)).toContain('甲組未送出的內容')}finally{await act(async()=>root.unmount());sessionStorage.clear();vi.unstubAllGlobals()}
})
