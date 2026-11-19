import {test,expect} from 'vitest'
import {scoringFixture} from '../fixtures/scoring/setup'
import {activityView} from '../../apps/server/src/activity/views'
test('students receive only own scores, wagers and ledger; another judgment leaves their snapshot identical',async()=>{
 const f=await scoringFixture()
 const a={role:'student' as const,activity_id:'a',group_id:'A'},b={...a,group_id:'B'}
 try{
  expect((await activityView(f.db,'a',a))?.totalScore).toBe(0)
  await f.op('start',{time:1000});await f.open();await f.submit('A',3);await f.submit('B',2);await f.close()
  const before=await activityView(f.db,'a',a)
  await f.judge('B','incorrect')
  expect(await activityView(f.db,'a',a)).toEqual(before)
  expect((await activityView(f.db,'a',b))?.totalScore).toBe(-2)
  expect(JSON.stringify(await activityView(f.db,'a',a))).not.toContain('total_score')
  const owner=await activityView(f.db,'a',{role:'teacher',activity_id:null,group_id:null,teacher_id:'t'})
  expect(owner?.groups?.find(g=>g.id==='B')?.totalScore).toBe(-2)
 }finally{await f.db.close()}
})
