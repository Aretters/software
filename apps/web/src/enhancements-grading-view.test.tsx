// @vitest-environment jsdom
import React from 'react'
import {test,expect,vi} from 'vitest'
import {dom,click,select} from '../../../tests/fixtures/enhancements/dom'
import {GradingBatch} from './teacher/GradingBatch'
import {ProgressFilter} from './teacher/ProgressFilter'
import type {View} from './api/useActivityView'

const answers=[{groupId:'A',groupName:'甲',answerText:'最快答案',receiptSeq:1,judgmentRevision:0,status:'pending'},{groupId:'B',groupName:'乙',answerText:'較晚答案',receiptSeq:2,judgmentRevision:0,status:'pending'}]
test('grading retains selection/intent on lost response, handles conflict atomically, and restores persisted undo history',async()=>{
 const f=dom(),bodies:Record<string,unknown>[]=[],batchId='00000000-0000-4000-8000-000000000001';let state='empty'
 vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{
  if(options?.method){bodies.push(JSON.parse(String(options.body)));if(bodies.length===1)throw Error('offline');if(bodies.length===2)return Response.json({message:'版本衝突'},{status:409});state=url.endsWith('/undo')?'undone':'applied';return Response.json({batchId,resultRevision:bodies.length,batchRevision:state==='undone'?1:0})}
  return Response.json({items:state==='empty'?[]:[{batchId,questionNo:'1',status:state,batchRevision:state==='undone'?1:0,undoable:state==='applied'}],nextCursor:null})
 }))
 const button=(text:string)=>Array.from(f.el.querySelectorAll('button')).find(b=>b.textContent===text)!
 try{
  await f.render(<GradingBatch id="a" questionNo="1" answers={answers} closed revision={0}/>);expect(f.el.querySelectorAll('tbody tr')[0].textContent).toContain('最快答案')
  for(const checkbox of Array.from(f.el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')))await click(checkbox)
  expect(f.el.textContent).toContain('已選 2 組');await click(button('所選組別判對'));expect(f.el.textContent).toContain('offline')
  await f.render(<GradingBatch id="a" questionNo="1" answers={answers.map(a=>({...a,judgmentRevision:1}))} closed revision={1}/>);await click(button('所選組別判對'));expect(bodies[1]).toEqual(bodies[0]);expect(f.el.textContent).toContain('整批不會部分修改')
  await click(button('所選組別判對'));expect(bodies[2].requestId).not.toBe(bodies[0].requestId);expect(bodies[2].targets).toEqual([{groupId:'A',expectedJudgmentRevision:1},{groupId:'B',expectedJudgmentRevision:1}]);expect(f.el.textContent).toContain('已選 0 組')
  await click(button('復原這批'));expect(bodies[3]).toMatchObject({expectedBatchRevision:0});expect(f.el.textContent).toContain('已復原')
  await f.render(<GradingBatch key="reload" id="a" questionNo="1" answers={answers} closed revision={4}/>);expect(button('復原這批').disabled).toBe(true);expect(f.el.textContent).toContain('已復原')
 }finally{await f.close();vi.unstubAllGlobals()}
})

test('teacher progress changes only the filter, disables open grading and resets selected child when activity changes',async()=>{
 const f=dom(),calls:string[]=[]
 vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{expect(options?.method).toBeUndefined();calls.push(url);if(url.includes('/progress?')){const no=new URL(url,'http://test').searchParams.get('questionNo')!;return Response.json({selectedQuestion:no,groupCount:5,submittedGroupCount:no==='2'?3:1,answers})}return Response.json({items:[],nextCursor:null})}))
 const view:View={phase:'answer',questions:['1','2'],rounds:[{questionNo:'1',status:'closed'},{questionNo:'2',status:'open'}] as View['rounds'],currentRound:{questionNo:'1'} as View['currentRound']}
 try{
  await f.render(<ProgressFilter id="a" view={view}/>);expect(f.el.textContent).toContain('完成 1 組')
  await select(f.el.querySelector('select')!,'2');expect(f.el.textContent).toContain('完成 3 組');expect(f.el.querySelector<HTMLInputElement>('input[type=checkbox]')?.disabled).toBe(true)
  await f.render(<ProgressFilter id="b" view={{phase:'answer',questions:['3'],rounds:[{questionNo:'3',status:'closed'}] as View['rounds']}}/>);expect(f.el.querySelector('select')?.value).toBe('3');expect(calls.at(-2)??calls.at(-1)).toBeTruthy();expect(calls.some(c=>c.includes('/b/progress?questionNo=3'))).toBe(true)
 }finally{await f.close();vi.unstubAllGlobals()}
})
