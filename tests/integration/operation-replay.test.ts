import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {scoringFixture} from '../fixtures/scoring/setup'
test('replay precedes revision checks, different intent collides and concurrent opposite judgments conflict',async()=>{
 const f=await scoringFixture()
 try{
  await f.op('start',{time:1000});const requestId=randomUUID()
  const input={questionNo:'1',expectedRevision:0,requestId,time:10000}
  const initial=await f.op('round-open',input)
  expect(await f.op('round-open',{...input,time:15000})).toEqual(initial)
  expect(await f.op('round-open',{...input,requestId:randomUUID(),time:16000})).toEqual(initial)
  await expect(f.op('round-open',{...input,questionNo:'2'})).rejects.toThrow('REQUEST_CONFLICT')
  await f.submit();await f.close()
  const responses=await Promise.allSettled([f.judge('A','correct',0),f.judge('A','incorrect',0)])
  expect(responses.filter(r=>r.status==='fulfilled')).toHaveLength(1)
  expect(responses.filter(r=>r.status==='rejected')).toHaveLength(1)
  const [count]=await f.db.execute([{sql:'SELECT COUNT(*) n FROM score_entry',mode:'get'}]);expect(count).toEqual({n:1})
 }finally{await f.db.close()}
})

test('ledger insertion failure rolls back judgment and receipt, allowing the same operation to retry',async()=>{
 const f=await scoringFixture()
 try{
  await f.op('start',{time:1});await f.open();await f.submit();await f.close()
  await f.db.execute([{sql:"CREATE TRIGGER test_ledger_failure BEFORE INSERT ON score_entry BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;"}])
  const requestId=randomUUID()
  await expect(f.judge('A','correct',0,requestId)).rejects.toThrow()
  const [judgment,entry,receipt]=await f.db.execute([{sql:"SELECT status,revision FROM judgment WHERE group_id='A'",mode:'get'},{sql:'SELECT COUNT(*) n FROM score_entry',mode:'get'},{sql:"SELECT COUNT(*) n FROM operation_receipt WHERE kind='judge'",mode:'get'}])
  expect(judgment).toEqual({status:'pending',revision:0});expect(entry).toEqual({n:0});expect(receipt).toEqual({n:0})
  await f.db.execute([{sql:'DROP TRIGGER test_ledger_failure'}])
  expect(await f.judge('A','correct',0,requestId)).toMatchObject({totalScore:3,delta:3})
 }finally{await f.db.close()}
})
