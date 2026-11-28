// @vitest-environment jsdom
import React from 'react'
import {test,expect,vi} from 'vitest'
import {dom} from '../../../tests/fixtures/enhancements/dom'
import {Join} from './student/Join'
import {ExtendedResults} from './results/ExtendedResults'
import type {View} from './api/useActivityView'

// After an edition-2 activity ends with 公用成績 on, students saw the scoreboard twice: once on the results page
// and again inside the extended results. It now appears once.
const view=(edition:1|2)=>({phase:'results',profile:'extended',rulesVersion:'classroom-v1',rulesEdition:edition,publicScoresEnabled:true,publicVersion:1,questions:['1'],results:[],groups:[]})
const respond=(edition:1|2)=>vi.fn(async(url:string)=>url.endsWith('/view')?Response.json(view(edition))
  :url.endsWith('/leaderboard')?Response.json({publicVersion:1,provisional:false,rows:[{groupName:'甲組',wagerScore:1,speedScore:2,totalScore:3,rank:1}]})
  :Response.json({message:'尚未公布'},{status:409}))
const boards=(el:HTMLElement)=>[...el.querySelectorAll('h2')].filter(h=>h.textContent==='公用成績').length

test('an ended edition-2 activity shows 公用成績 once to the group',async()=>{
  const f=dom();vi.stubGlobal('fetch',respond(2))
  try{
    await f.render(<Join verified={{activityId:'a1',groupId:'g1',groupName:'甲組',courseId:'c1'} as never}/>)
    await vi.waitFor(()=>expect(boards(f.el)).toBeGreaterThan(0))
    expect(boards(f.el)).toBe(1)
  }finally{await f.close();vi.unstubAllGlobals()}
})

test('extended results still show 公用成績 for edition-1 activities, but not for edition 2',async()=>{
  for(const [edition,expected] of [[1,1],[2,0]] as const){
    const f=dom();vi.stubGlobal('fetch',respond(edition))
    try{
      await f.render(<ExtendedResults id="a1" role="student" view={view(edition) as unknown as View}/>)
      expect(boards(f.el)).toBe(expected)
    }finally{await f.close();vi.unstubAllGlobals()}
  }
})
