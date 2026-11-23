import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {gradingHttp} from '../fixtures/enhancements/grading'

test('batch and undo move scores atomically through ranking, report, replay and public projection without duplicate data',async()=>{
 const f=await gradingHttp()
 try{
  const requestId=randomUUID(),r=await f.batch([0,1,2,3,4],'correct',0,requestId)
  expect(r.statusCode).toBe(200);expect(r.json().resultRevision).toBe(1)
  const once=(await f.req(f.base+'/ranking',undefined,f.owner.cookie)).json()
  expect(once.rows.map((g:{totalScore:number})=>g.totalScore)).toEqual([7,3,3,2,1])
  const replayed=await f.batch([4,3,2,1,0],'correct',0,requestId);expect(replayed.json()).toEqual(r.json())
  expect((await f.req(f.base+'/grading-batches/'+r.json().batchId+'/undo',{expectedBatchRevision:0,requestId:randomUUID()},f.owner.cookie)).json().resultRevision).toBe(2)
  const rank=(await f.req(f.base+'/ranking',undefined,f.owner.cookie)).json();expect(rank.resultRevision).toBe(2);expect(rank.rows.every((g:{totalScore:number;rank:number})=>g.totalScore===0&&g.rank===1)).toBe(true)
  const report=(await f.req(f.base+`/groups/${f.groups[0].id}/report`,undefined,f.owner.cookie)).json();expect(report.resultRevision).toBe(2);expect(report.rows[0]).toMatchObject({score:0,status:'pending'})
  const replay=(await f.req(f.base+'/replay?questionNo='+encodeURIComponent('1（1）'),undefined,f.owner.cookie)).json();expect(replay.resultRevision).toBe(2);expect(replay.events.every((e:{totalScore:number;formalWinner:boolean})=>e.totalScore===0&&!e.formalWinner)).toBe(true)
  const publicResult=(await f.req(`/student/activities/${f.id}/leaderboard`,undefined,f.groups[0].cookie,'student')).json();expect(publicResult.rows.every((g:{totalScore:number})=>g.totalScore===0)).toBe(true)
  const currentView=(await f.req(f.base+'/view',undefined,f.owner.cookie)).json()
  const ownReport=await f.req(`/student/activities/${f.id}/report`,undefined,f.groups[0].cookie,'student')
  expect(publicResult.publicVersion).toBe(currentView.publicVersion);expect(ownReport.json().publicVersion).toBe(publicResult.publicVersion);expect(ownReport.headers['x-public-version']).toBe(String(publicResult.publicVersion))
  expect((await f.req(f.base+'/results.csv',undefined,f.owner.cookie)).headers['x-result-revision']).toBe('2')
  const [counts]=await f.db.execute([{sql:'SELECT (SELECT COUNT(*) FROM submission WHERE activity_id=?) AS submissions,(SELECT COUNT(*) FROM grading_batch WHERE activity_id=?) AS batches',params:[f.id,f.id],mode:'get'}]);expect(counts).toEqual({submissions:10,batches:1})
  const b=await f.batch([0,1],'correct',2);expect(b.statusCode).toBe(200)
  await f.judge(0,'incorrect',3)
  const previous=(await f.req(f.base+'/ranking',undefined,f.owner.cookie)).body
  expect((await f.req(f.base+'/grading-batches/'+b.json().batchId+'/undo',{expectedBatchRevision:0,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(409)
  expect((await f.req(f.base+'/ranking',undefined,f.owner.cookie)).body).toBe(previous)
 }finally{await f.close()}
},15000)
