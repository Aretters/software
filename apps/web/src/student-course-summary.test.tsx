// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect} from 'vitest'
import {StudentCourseSummary,ActivityScoreLabel} from './courses/StudentCourseSummary'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true

test('[009-ROW4] scores distinguish zero, pending, absent and provisional',async()=>{
 const el=document.createElement('div'),root=createRoot(el)
 try{
  await act(async()=>root.render(<StudentCourseSummary summary={{membershipId:'m',groupId:'g',publishedTotalScore:-2,provisional:true,activities:[]}}/>))
  expect(el.textContent).toContain('課程已公布總分：-2')
  expect(el.textContent).toContain('暫定')
  expect(el.textContent).toContain('尚無活動')
 }finally{await act(async()=>root.unmount())}
})

for(const [publication,total,expected] of [['not-participated',null,'未參加 · —'],['unpublished',null,'待公布'],['published',0,'已公布得分：0'],['published',-2,'已公布得分：-2']] as const)test('[009-ROW4] '+expected,async()=>{
 const el=document.createElement('div'),root=createRoot(el)
 try{await act(async()=>root.render(<ActivityScoreLabel score={{activityId:'a',participated:publication!=='not-participated',publication,wagerScore:total,speedScore:total===null?null:0,totalScore:total,provisional:false}}/>));expect(el.textContent).toContain(expected)}finally{await act(async()=>root.unmount())}
})
