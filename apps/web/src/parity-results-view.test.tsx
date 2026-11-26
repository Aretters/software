// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect} from 'vitest'
import {Results} from './student/Results'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true

test('F-12: classroom results list each winner with the answer, or 待批改／無組答對／無人作答',async()=>{
  const el=document.createElement('div'),root=createRoot(el)
  await act(async()=>root.render(<Results results={[
    {questionNo:'1',groupName:'甲',answerText:'氧氣',state:'correct',submitted:true},
    {questionNo:'2',groupName:null,answerText:null,state:'none',submitted:true},
    {questionNo:'3',groupName:null,answerText:null,state:'pending',submitted:true},
    {questionNo:'4',groupName:null,answerText:null,state:'none',submitted:false},
  ]}/>))
  const rows=[...el.querySelectorAll('tbody tr')].map(r=>[...r.querySelectorAll('td')].map(c=>c.textContent))
  expect(rows).toEqual([['1','甲','氧氣'],['2','無組答對','—'],['3','待批改','—'],['4','無人作答','—']])
  await act(async()=>root.unmount())
})
