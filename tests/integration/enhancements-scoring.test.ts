import { expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import { imageCase } from '../fixtures/enhancements/scenarios'
import { closedClassroom } from '../fixtures/enhancements/closed'
import { calculateScores } from '../../apps/server/src/activity/score-components'
import { teachingOperation } from '../../apps/server/src/activity/teaching-engine'

test('wager and speed follow all fifteen image values; zero wager earns four and totals may be negative', () => {
  const scores = calculateScores(imageCase.map((row, i) => ({ ...row, receiptSeq: i + 1 })))
  expect(scores.map(row => [row.wagerScore, row.speedScore, row.totalScore])).toEqual([[-3,0,-3],[0,4,4],[2,2,4],[1,1,2],[3,0,3]])
})

test('earlier pending blocks uncertain speed, later pending cannot undo confirmed awards or fourth-place zero', () => {
  const rows = imageCase.map((row, i) => ({ ...row, receiptSeq: i + 1, status: 'correct' }))
  expect(calculateScores([{ ...rows[0], status: 'pending' }, ...rows.slice(1)])[1]).toMatchObject({ wagerScore: 0, speedScore: 0, provisionalReason: 'earlier-pending' })
  const result = calculateScores([...rows.slice(0, 3), { ...rows[3], status: 'pending' }, rows[4]])
  expect(result.map(row => row.speedScore)).toEqual([4,2,1,0,0])
  expect(result[4].provisionalReason).toBeNull()
  expect(calculateScores(rows.map(row => ({ ...row, status: 'incorrect' }))).every(row => row.speedScore === 0)).toBe(true)
  for (const wager of [-1, 4, '3', null, 0.5]) expect(() => calculateScores([{ ...rows[0], wager }])).toThrow('INVALID_WAGER')
})

test('judgments redistribute other groups through independent score versions, no old ledger and no duplicate retry', () => {
  const f = closedClassroom()
  try {
    for (const row of imageCase) teachingOperation(f.db, 'judge', { id:'fixture',group:row.groupId,questionNo:'1（1）',status:row.status,expectedRevision:0,requestId:randomUUID(),actor:f.actor })
    expect(f.db.prepare('SELECT wager_score,speed_score FROM score_component_state ORDER BY group_id').all()).toEqual(imageCase.map(row => ({ wager_score: row.wagerScore, speed_score: row.speedScore })))
    const request = { id:'fixture',group:'A',questionNo:'1（1）',status:'correct',expectedRevision:1,requestId:randomUUID(),actor:f.actor }
    const first = teachingOperation(f.db, 'judge', request)
    const count = f.db.prepare('SELECT COUNT(*) AS n FROM score_component_entry').get()
    expect(teachingOperation(f.db, 'judge', request)).toEqual(first)
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM score_component_entry').get()).toEqual(count)
    expect(f.db.prepare("SELECT revision FROM judgment WHERE group_id='B'").get()).toEqual({ revision:1 })
    expect(f.db.prepare('SELECT speed_score FROM score_component_state ORDER BY group_id').all()).toEqual([4,2,1,0,0].map(speed_score => ({ speed_score })))
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM score_entry').get()).toEqual({ n:0 })
    expect(f.db.prepare('SELECT receipt_seq FROM submission ORDER BY receipt_seq').all()).toEqual([1,2,3,4,5].map(receipt_seq => ({ receipt_seq })))
    expect(() => teachingOperation(f.db, 'judge', { ...request, status:'incorrect' })).toThrow('REQUEST_CONFLICT')
  } finally { f.close() }
})

test('open-unit, stale, wrong-owner and revoked replay are rejected without changing any score', () => {
  const f = closedClassroom()
  try {
    const request = { id:'fixture',group:'A',questionNo:'1（1）',status:'correct',expectedRevision:0,requestId:randomUUID(),actor:f.actor }
    expect(() => teachingOperation(f.db, 'judge', { ...request, expectedRevision:9 })).toThrow('VERSION_CONFLICT')
    expect(() => teachingOperation(f.db, 'judge', { ...request, actor:{...f.actor,teacher_id:'other-owner'} })).toThrow('LOGIN_REQUIRED')
    const success = teachingOperation(f.db, 'judge', request)
    expect(success).toBeTruthy()
    f.db.prepare('DELETE FROM session WHERE token_hash=?').run(f.actor.token_hash)
    expect(() => teachingOperation(f.db, 'judge', request)).toThrow('LOGIN_REQUIRED')
    expect(f.db.prepare("SELECT result_revision FROM activity WHERE id='fixture'").get()).toEqual({ result_revision:1 })
  } finally { f.close() }
})

import {classroomFlow,choice,options as choiceOptions} from '../fixtures/enhancements/flow'
import {randomUUID as uuid4} from 'node:crypto'

test('U3: submissions start pending/rev0 with zero score; first close applies auto judgments for all children in one resultRevision; replay and later review never re-apply',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1（1）',kind:'single-choice',options:choiceOptions,correctOptionId:'a'},{questionNo:'1（2）',kind:'single-choice',options:choiceOptions,correctOptionId:'a'}],groups:['A','B','C']})
 try{
  await f.start();await f.openUnit('1')
  expect((await f.submit('A','1',[choice('1（1）','a',3),choice('1（2）','b',0)])).statusCode).toBe(200)
  expect((await f.submit('B','1',[choice('1（1）','a',0),choice('1（2）','a',2)])).statusCode).toBe(200)
  expect((await f.submit('C','1',[choice('1（1）','b',1),choice('1（2）','a',1)])).statusCode).toBe(200)
  const rows=async()=>(await f.db.execute<[{g:string;q:string;status:string;revision:number;w:number;s:number}[]]>([{sql:'SELECT g.display_name AS g,j.question_no AS q,j.status,j.revision,c.wager_score AS w,c.speed_score AS s FROM judgment j JOIN activity_group g ON g.activity_id=j.activity_id AND g.id=j.group_id JOIN score_component_state c USING(activity_id,group_id,question_no) WHERE j.activity_id=? ORDER BY q,g',params:[f.id],mode:'all'}]))[0]
  expect((await rows()).every(r=>r.status==='pending'&&r.revision===0&&r.w===0&&r.s===0)).toBe(true)
  expect((await f.teacherView()).resultRevision).toBe(0)
  const seqBefore=(await f.db.execute<[{q:string;seq:number}[]]>([{sql:'SELECT question_no AS q,receipt_seq AS seq FROM submission WHERE activity_id=? ORDER BY receipt_seq',params:[f.id],mode:'all'}]))[0]
  const closeId=uuid4(),closed=await f.closeUnit('1',closeId)
  expect(closed.statusCode).toBe(200)
  expect((await f.teacherView()).resultRevision).toBe(1)
  expect((await rows()).map(r=>[r.q,r.g,r.status,r.revision,r.w,r.s])).toEqual([
   ['1（1）','A','correct',1,3,4],['1（1）','B','correct',1,0,2],['1（1）','C','incorrect',1,-1,0],
   ['1（2）','A','incorrect',1,0,0],['1（2）','B','correct',1,2,4],['1（2）','C','correct',1,1,2]])
  const ledger=async()=>(await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM score_component_entry WHERE activity_id=?',params:[f.id],mode:'get'}]))[0].n
  const entries=await ledger()
  // Replaying the same close returns the original receipt and changes nothing.
  const replay=await f.req(f.base+'/units/close',{unitId:'1',expectedRevision:1,requestId:closeId},f.owner.cookie)
  expect(replay.json()).toEqual(closed.json())
  expect(await ledger()).toBe(entries);expect((await f.teacherView()).resultRevision).toBe(1)
  // Manual review overrides the auto result, redistributes speed and keeps the original receipt order.
  expect((await f.judge('A','1（1）','incorrect')).statusCode).toBe(200)
  expect((await rows()).filter(r=>r.q==='1（1）').map(r=>[r.g,r.w,r.s])).toEqual([['A',-3,0],['B',0,4],['C',-1,0]])
  await f.req(f.base+'/units/close',{unitId:'1',expectedRevision:1,requestId:closeId},f.owner.cookie)
  expect((await rows()).find(r=>r.q==='1（1）'&&r.g==='A')!.status).toBe('incorrect')
  expect((await f.db.execute<[{q:string;seq:number}[]]>([{sql:'SELECT question_no AS q,receipt_seq AS seq FROM submission WHERE activity_id=? ORDER BY receipt_seq',params:[f.id],mode:'all'}]))[0]).toEqual(seqBefore)
  // Same status again is a no-op: no new version, no new ledger rows.
  const same=await ledger(),revision=(await f.teacherView()).resultRevision
  expect((await f.judge('A','1（1）','incorrect')).statusCode).toBe(200)
  expect([await ledger(),(await f.teacherView()).resultRevision]).toEqual([same,revision])
  expect(await f.totals()).toEqual({A:-3,B:10,C:2})
 }finally{await f.close()}
},20000)

test('wager must be the integer 0–3: strings, fractions, negatives and 4 are rejected without consuming a receipt',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'}],groups:['A']})
 try{
  await f.start();await f.openUnit('1')
  // Each attempt uses a fresh device of the same group so the per-device submit throttle does not mask validation.
  for(const wager of ['3',1.5,-1,4,null]){const device=f.responseCookie(await f.join('A'));expect((await f.submit('A','1',[{questionNo:'1',answerText:'答',wager}],undefined,device)).json().code).toBe('INVALID_BATCH')}
  const [n]=await f.db.execute<[{n:number}]>([{sql:'SELECT next_receipt_seq AS n FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect((await f.submit('A','1',[{questionNo:'1',answerText:'答',wager:0}])).statusCode).toBe(200)
  const [m]=await f.db.execute<[{seq:number}]>([{sql:'SELECT receipt_seq AS seq FROM submission WHERE activity_id=?',params:[f.id],mode:'get'}])
  expect(m.seq).toBe(n.n)
 }finally{await f.close()}
},20000)
