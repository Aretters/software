import {test,expect} from 'vitest'
import {scoringFixture} from '../fixtures/scoring/setup'
test('new activity starts waiting, opens in order and end closes the active round once',async()=>{
 const f=await scoringFixture()
 try{
  expect(await f.op('start',{time:1000})).toBe(true)
  await expect(f.submit()).rejects.toThrow('ROUND_CLOSED')
  await expect(f.open('2')).rejects.toThrow('ROUND_ORDER')
  expect((await f.open()).status).toBe('open')
  await expect(f.open('2')).rejects.toThrow('ROUND_ORDER')
  await f.submit()
  expect(await f.op('end',{time:20000})).toBe(true)
  expect((await f.judge()).totalScore).toBe(3)
  await expect(f.submit('B')).rejects.toThrow('WRONG_PHASE')
  expect(await f.op('end',{time:21000})).toBe(false)
  const [streak]=await f.db.execute([{sql:"SELECT miss_streak FROM priority_state WHERE group_id='B'",mode:'get'}]);expect(streak).toEqual({miss_streak:1})
 }finally{await f.db.close()}
})
