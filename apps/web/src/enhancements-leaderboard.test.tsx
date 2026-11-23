// @vitest-environment jsdom
import React,{act} from 'react'
import {test,expect,vi} from 'vitest'
import {dom,deferred} from '../../../tests/fixtures/enhancements/dom'
import {PublicLeaderboard} from './results/PublicLeaderboard'
const scores=(version:number,name='本組',score=-3)=>({publicVersion:version,provisional:true,rows:[{groupName:name,wagerScore:score,speedScore:4,totalScore:score+4,rank:1}]})
test('standalone public polling shows components, ignores older versions, and clears scores on disabled/unauthorized responses',async()=>{
 vi.useFakeTimers();const f=dom(),fetch=vi.fn().mockResolvedValueOnce(Response.json(scores(5))).mockResolvedValueOnce(Response.json(scores(4,'過期組',0))).mockResolvedValueOnce(Response.json({message:'未啟用公用成績'},{status:409}))
 vi.stubGlobal('fetch',fetch)
 try{
  await f.render(<PublicLeaderboard id="a" role="teacher"/>);expect(f.el.textContent).toContain('暫定成績');expect(f.el.textContent).toContain('押注分');expect(f.el.textContent).toContain('-3')
  expect(fetch.mock.calls[0][0]).toBe('/teacher/activities/a/leaderboard');expect(fetch.mock.calls.some(c=>String(c[0]).endsWith('/view'))).toBe(false)
  await act(async()=>vi.advanceTimersByTimeAsync(1000));expect(f.el.textContent).not.toContain('過期組');expect(f.el.textContent).toContain('本組')
  await act(async()=>vi.advanceTimersByTimeAsync(1000));expect(f.el.querySelector('[role=alert]')?.textContent).toContain('未啟用');expect(f.el.textContent).not.toContain('本組')
 }finally{await f.close();vi.useRealTimers();vi.unstubAllGlobals()}
})
test('switching activity discards old responses; empty/loading and forbidden states are explicit',async()=>{
 const f=dom(),old=deferred<Response>(),current=deferred<Response>(),fetch=vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise).mockResolvedValueOnce(Response.json({message:'請重新加入'},{status:401}))
 vi.stubGlobal('fetch',fetch)
 try{
  await f.render(<PublicLeaderboard id="a"/>);expect(f.el.querySelector('[role=status]')?.textContent).toContain('取得成績')
  await f.render(<PublicLeaderboard id="b"/>);await act(async()=>current.resolve(Response.json({publicVersion:1,provisional:false,rows:[]})));expect(f.el.textContent).toContain('尚無小組')
  await act(async()=>old.resolve(Response.json(scores(99,'他活動組'))));expect(f.el.textContent).not.toContain('他活動組')
  await f.render(<PublicLeaderboard id="c"/>);expect(f.el.querySelector('[role=alert]')?.textContent).toContain('重新加入');expect(f.el.querySelector('tbody')).toBeNull()
 }finally{await f.close();vi.unstubAllGlobals()}
})
