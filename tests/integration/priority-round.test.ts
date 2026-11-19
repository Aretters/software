import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {ClassroomDatabase} from '../../apps/server/src/db/writer'
import {test,expect} from 'vitest'
import {scoringFixture} from '../fixtures/scoring/setup'
test('three misses grants shared priority; exact deadline opens to everyone; close is counted once',async()=>{
 const f=await scoringFixture()
 try{
  await f.op('start',{time:1000})
  for(let i=1;i<=3;i++){
   await f.open(String(i),i*10000);expect(await f.submit('A',1,String(i),i*10000+1)).toBe('accepted');await f.close(String(i))
   if(i===2){const [row]=await f.db.execute([{sql:"SELECT miss_streak FROM priority_state WHERE group_id='B'",mode:'get'}]);expect(row).toEqual({miss_streak:2})}
  }
  const fourth=await f.open('4',40000);expect(fourth.priorityUntil).toBe(43000)
  const [eligible]=await f.db.execute([{sql:"SELECT group_id FROM round_eligibility WHERE question_no='4' AND eligible=1 ORDER BY group_id",mode:'all'}]);expect(eligible).toEqual([{group_id:'B'},{group_id:'C'}])
  await expect(f.submit('B',1,'4',39999)).rejects.toThrow('ROUND_CLOSED')
  await expect(f.submit('A',1,'4',42999)).rejects.toThrow('PRIORITY_WAIT')
  expect(await f.submit('B',1,'4',42999)).toBe('accepted')
  expect(await f.submit('A',1,'4',43000)).toBe('accepted')
  expect(await f.submit('C',1,'4',43001)).toBe('accepted')
  await f.close('4')
  const [row]=await f.db.execute([{sql:"SELECT miss_streak FROM priority_state WHERE group_id='B'",mode:'get'}]);expect(row).toEqual({miss_streak:0})
 }finally{await f.db.close()}
})
test('unused eligibility is consumed and empty rounds increment every group once',async()=>{
 const f=await scoringFixture()
 try{
  await f.op('start',{time:1})
  for(let i=1;i<=3;i++){await f.open(String(i),i*10000);await f.close(String(i))}
  expect((await f.open('4',40000)).priorityUntil).toBe(43000)
  await f.close('4');await f.close('4')
  const [rows]=await f.db.execute([{sql:'SELECT miss_streak FROM priority_state',mode:'all'}]);expect(rows).toEqual([{miss_streak:1},{miss_streak:1},{miss_streak:1}])
 }finally{await f.db.close()}
})

test('restart retains deadline and eligibility; replay never starts a second timer',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'priority-restart-')),path=join(folder,'db.sqlite')
 const f=await scoringFixture(4,path)
 let reopened:ClassroomDatabase|undefined
 try{
  await f.op('start',{time:1})
  await f.db.execute([{sql:"UPDATE priority_state SET miss_streak=3 WHERE group_id='B'"}])
  const data={id:'a',questionNo:'1',expectedRevision:0,requestId:randomUUID(),time:10000}
  const original=await f.db.operation('round-open',data)
  await f.db.close();reopened=new ClassroomDatabase(path)
  expect(await reopened.operation('round-open',{...data,time:99999})).toEqual(original)
  await expect(reopened.operation('submit',{id:'a',group:'A',questionNo:'1',answer:'甲',wager:1,time:12999})).rejects.toThrow('PRIORITY_WAIT')
  expect(await reopened.operation('submit',{id:'a',group:'B',questionNo:'1',answer:'乙',wager:1,time:12999})).toBe('accepted')
  expect(await reopened.operation('submit',{id:'a',group:'A',questionNo:'1',answer:'甲',wager:1,time:13000})).toBe('accepted')
 }finally{if(reopened)await reopened.close();else await f.db.close();rmSync(folder,{recursive:true,force:true})}
})
