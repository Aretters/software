// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,test,vi} from 'vitest'
import {TeacherWorkspace} from './teacher/TeacherWorkspace'
import {ScoringControls} from './teacher/ScoringControls'
import {TeacherResults} from './teacher/Results'
import type {View} from './api/useActivityView'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test.each([['prepare','settings'],['answer','monitor'],['results','results']] as const)('owner %s defaults to %s',async(phase,work)=>{
 const el=document.createElement('div'),root=createRoot(el)
 try{await act(async()=>root.render(<TeacherWorkspace id="a1" phase={phase} settings={<p>設定內容</p>} monitor={<p>批改內容</p>} results={<p>結果內容</p>}/>));expect(el.querySelector('[aria-current="page"]')?.getAttribute('data-work')).toBe(work)}finally{await act(async()=>root.unmount())}
})
test('assistant retains closed grading but no open-close buttons, CSV or owner tools',async()=>{
 const el=document.createElement('div'),root=createRoot(el),fetch=vi.fn();vi.stubGlobal('fetch',fetch)
 const view:View={phase:'answer',mode:'scoring-priority',profile:'extended',rulesVersion:'classroom-v1',rulesEdition:2,viewerRole:'assistant',openingMode:'all',questions:['1'],units:[{id:'1',status:'open',revision:1,kind:'single',ordinal:0,openedAt:1,priorityUntil:0,questionNos:['1']}],groups:[{id:'g1',name:'甲',submissions:[{questionNo:'1',answerText:'答案',status:'pending',revision:0,wager:1}]}],rounds:[{questionNo:'1',ordinal:0,status:'closed',revision:1,openedAt:1,priorityUntil:0,closedAt:2}]}
 try{await act(async()=>root.render(<ScoringControls id="a1" view={view}/>));expect(el.textContent).toContain('判為答對');expect(el.textContent).not.toContain('關閉第');await act(async()=>root.render(<TeacherResults id="a1" view={{...view,phase:'results'}} results={[]} panel="tools"/>));expect(el.querySelector('button')).toBeNull();expect(fetch).not.toHaveBeenCalled()}finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
test('assistant direct tools link is rejected and role revocation removes private panels',async()=>{
 const el=document.createElement('div'),root=createRoot(el)
 try{await act(async()=>root.render(<TeacherWorkspace id="a1" phase="results" assistant work="tools" tools={<p>私有工具</p>} monitor={<p>批改</p>} results={<p>已公布結果</p>}/>));expect(el.textContent).not.toContain('私有工具');expect(el.querySelector('[data-work="tools"]')).toBeNull();expect(el.querySelector('[aria-current="page"]')?.getAttribute('data-work')).toBe('results')}finally{await act(async()=>root.unmount())}
})
