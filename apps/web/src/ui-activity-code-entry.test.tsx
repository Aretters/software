// @vitest-environment jsdom
import React,{act} from 'react'
import {afterEach,expect,test,vi} from 'vitest'
import {dom} from '../../../tests/fixtures/enhancements/dom'
import {Courses} from './courses/Courses'

// 011 T013: the 「使用活動代碼加入」 entry is offered from My Courses as a secondary, independent entry.
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})
async function settle(){await act(async()=>{await new Promise(r=>setTimeout(r,30))})}

test('My Courses offers the independent activity-code entry as a link, with reads only',async()=>{
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  calls.push({method:init?.method??'GET',url:String(url)})
  return Response.json({uid:'u1',displayName:'甲',groups:[]})
 })
 vi.stubGlobal('fetch',fetch)
 const f=dom()
 await f.render(<Courses role="student" screen="home" onNavigate={()=>{}}/>)
 await settle()
 const entry=f.el.querySelector<HTMLAnchorElement>('a[href="/student?courses=1&screen=activity-code"]')
 expect(entry?.textContent).toBe('使用活動代碼加入')
 expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
})
