import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {scoringFixture} from '../fixtures/scoring/setup'
test('wager lock, closed-only judgment, delta ledger and replay are atomic',async()=>{
 const f=await scoringFixture()
 try{
  await f.op('start',{time:1000});await f.open()
  for(const invalid of [undefined,null,'', '3',0.5,-1,4])await expect(f.op('submit',{group:'A',questionNo:'1',answer:'測試',wager:invalid,time:10001})).rejects.toThrow('INVALID_WAGER')
  expect(await f.submit()).toBe('accepted')
  expect(await f.submit('A',1)).toBe('duplicate')
  await f.submit('B',2);await f.submit('C',0)
  await expect(f.judge()).rejects.toThrow('ROUND_CLOSED')
  await f.close()
  const id=randomUUID(),first=await f.judge('A','correct',0,id)
  expect(first).toMatchObject({totalScore:3,delta:3,revision:1})
  for(let i=0;i<10;i++)expect(await f.judge('A','correct',0,id)).toEqual(first)
  expect(await f.judge('B','incorrect')).toMatchObject({totalScore:-2,delta:-2})
  expect(await f.judge('A','incorrect',1)).toMatchObject({totalScore:-3,delta:-6,revision:2})
  expect(await f.judge('A','correct',2)).toMatchObject({totalScore:3,delta:6,revision:3})
  expect(await f.judge('A','correct',0,id)).toEqual(first)
  expect(await f.judge('C','incorrect')).toMatchObject({totalScore:0,delta:0,revision:1})
  const [rows]=await f.db.execute([{sql:"SELECT SUM(delta) total FROM score_entry WHERE group_id='A'",mode:'get'}]);expect(rows).toEqual({total:3})
  await expect(f.judge('A','incorrect',0)).rejects.toThrow('VERSION_CONFLICT')
  await expect(f.db.execute([{sql:'UPDATE score_entry SET delta=99'}])).rejects.toThrow()
 }finally{await f.db.close()}
})
