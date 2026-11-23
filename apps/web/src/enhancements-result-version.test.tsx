// @vitest-environment jsdom
import React,{act} from 'react'
import {test,expect,vi} from 'vitest'
import {dom,deferred} from '../../../tests/fixtures/enhancements/dom'
import {useResult} from './results/useResult'
import {ScoreBreakdown} from './results/ScoreBreakdown'
function Score({revision}:{revision:number}){const {data,error}=useResult<{wagerScore:number;speedScore:number}>('/scores',revision);return <ScoreBreakdown wagerScore={data?.wagerScore} speedScore={data?.speedScore} error={error}/>}
test('late prior revision cannot replace current score and public-version mismatch does not become zero',async()=>{
 const f=dom(),old=deferred<Response>(),latest=deferred<Response>()
 const fetch=vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise).mockResolvedValueOnce(Response.json({publicVersion:2,wagerScore:0,speedScore:0}))
 vi.stubGlobal('fetch',fetch)
 try{
  await f.render(<Score revision={1}/>);expect(f.el.textContent).toContain('正在取得')
  await f.render(<Score revision={2}/>);await act(async()=>latest.resolve(Response.json({resultRevision:2,wagerScore:3,speedScore:4})));expect(f.el.textContent).toContain('合計：7')
  await act(async()=>old.resolve(Response.json({resultRevision:1,wagerScore:-3,speedScore:0})));expect(f.el.textContent).toContain('合計：7')
  await f.render(<Score revision={3}/>);expect(f.el.querySelector('[role=alert]')?.textContent).toContain('結果已更新');expect(f.el.textContent).not.toContain('合計：0')
 }finally{await f.close();vi.unstubAllGlobals()}
})

test('a request failure displays an actionable error and never fabricates a zero total',async()=>{
 const f=dom();vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('網路中斷，請重試')))
 try{await f.render(<Score revision={1}/>);expect(f.el.querySelector('[role=alert]')?.textContent).toContain('網路中斷');expect(f.el.textContent).not.toContain('合計：0')}finally{await f.close();vi.unstubAllGlobals()}
})
