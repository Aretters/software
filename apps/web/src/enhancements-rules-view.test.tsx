// @vitest-environment jsdom
import React from 'react'
import {test,expect,vi,afterEach} from 'vitest'
import {dom,click,select,submit,deferred} from '../../../tests/fixtures/enhancements/dom'
import {ActivityRules} from './teacher/ActivityRules'
import type {View} from './api/useActivityView'

afterEach(()=>vi.unstubAllGlobals())
const settle=()=>new Promise(r=>setTimeout(r,0))
const view={phase:'prepare',questions:[],activityRevision:3,durationSeconds:600,groups:[{id:'gx',name:'X'},{id:'gy',name:'Y'}]} as unknown as View
const rules={openingMode:'sequential',priorityPolicy:'lowest-current',revision:4,publicScoresEnabled:false,liveSheetEnabled:false,previousActivityId:null,groupMappings:[]}
function api(bodies:Record<string,unknown>[],reply:()=>Response=()=>Response.json({revision:5})){
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  if(init?.method){bodies.push(JSON.parse(String(init.body)));return reply()}
  if(url.endsWith('/rules'))return Response.json(rules)
  if(url.includes('previous-score-sources'))return Response.json({items:[{activityId:'prev',name:'上一場',resultRevision:9}],nextCursor:null})
  if(url.endsWith('/prev/view'))return Response.json({resultRevision:9,groups:[{id:'g1',name:'甲',totalScore:-1},{id:'g2',name:'乙',totalScore:5}]})
  throw Error('unexpected '+url)
 }))
}

test('shows a loading state, then the fixed three-second window and the whole-activity time; sequential sends lowest-current',async()=>{
 const bodies:Record<string,unknown>[]=[],gate=deferred<void>()
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{if(init?.method){bodies.push(JSON.parse(String(init.body)));return Response.json({revision:5})}if(url.endsWith('/rules')){await gate.promise;return Response.json(rules)}return Response.json({items:[],nextCursor:null})}))
 const f=dom()
 try{
  await f.render(<ActivityRules id="a" view={view}/>)
  expect(f.el.textContent).toContain('正在取得規則')
  gate.resolve();await settle();await settle()
  expect(f.el.textContent).toContain('優先時間固定 3 秒');expect(f.el.textContent).toContain('600 秒')
  await submit(f.el.querySelector('form')!)
  expect(bodies[0]).toMatchObject({openingMode:'sequential',priorityPolicy:'lowest-current',expectedRevision:4})
  expect(bodies[0]).not.toHaveProperty('groupMappings')
 }finally{await f.close()}
})

test('all mode requires an explicit choice: "none" is sent as none, previous-final needs a source and manual mapping',async()=>{
 const bodies:Record<string,unknown>[]=[];api(bodies)
 const f=dom()
 try{
  await f.render(<ActivityRules id="a" view={view}/>);await settle()
  const selects=()=>Array.from(f.el.querySelectorAll('select'))
  await select(selects()[0],'all')
  expect(selects()[1].value).toBe('none')
  await submit(f.el.querySelector('form')!)
  expect(bodies[0]).toMatchObject({openingMode:'all',priorityPolicy:'none'})
  await select(selects()[1],'previous-final')
  await submit(f.el.querySelector('form')!)
  expect(f.el.querySelector('[role=alert]')?.textContent).toContain('請先選已結算前場')
  expect(bodies).toHaveLength(1)
  await select(selects()[2],'prev');await settle();await settle()
  // Mapping is manual; groups are never matched by name, and an unmapped group gets no priority.
  expect(f.el.textContent).toContain('不配對，無優先資格')
  await select(selects()[3],'g1')
  await submit(f.el.querySelector('form')!)
  expect(bodies[1]).toMatchObject({openingMode:'all',priorityPolicy:'previous-final',previousActivityId:'prev',previousResultRevision:9,groupMappings:[{groupId:'gx',sourceGroupId:'g1'}]})
 }finally{await f.close()}
})

test('server errors are shown and the form stays usable',async()=>{
 const bodies:Record<string,unknown>[]=[];api(bodies,()=>Response.json({code:'VERSION_CONFLICT',message:'資料已更新，請載入最新版本再操作'},{status:409}))
 const f=dom()
 try{
  await f.render(<ActivityRules id="a" view={view}/>);await settle()
  await submit(f.el.querySelector('form')!)
  expect(f.el.querySelector('[role=alert]')?.textContent).toContain('資料已更新')
  expect(f.el.querySelector<HTMLButtonElement>('form button')!.disabled).toBe(false)
  await click(f.el.querySelector<HTMLButtonElement>('form button')!)
 }finally{await f.close()}
})

test('edition 2: no sheet-sync choice; the rules explain that an imported sheet is written back after each question closes (OpenSpec parity)',async()=>{
 const bodies:Record<string,unknown>[]=[];api(bodies)
 const f=dom()
 try{
  await f.render(<ActivityRules id="a" view={{...view,rulesEdition:2} as View}/>)
  await settle();await settle()
  expect(f.el.textContent).not.toContain('即時展示')
  expect([...f.el.querySelectorAll('select')].some(s=>s.textContent?.includes('不同步'))).toBe(false)
  expect(f.el.textContent).toContain('每題關閉、改判後自動把最快且未判錯的答案寫回原答案格「答案（組名）」；作答中的題目不寫入')
  await submit(f.el.querySelector('form')!)
  expect(bodies[0]).toMatchObject({liveSheetEnabled:false,priorityEnabled:true})
  expect(bodies[0]).not.toHaveProperty('syncAfterClose')
 }finally{await f.close()}
})
