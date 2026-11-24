import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short,choice,options} from '../fixtures/enhancements/flow'

const mixed=[{questionNo:'1（1）',kind:'single-choice' as const,options,correctOptionId:'a',referenceAnswer:'甲是正解'},{questionNo:'1（2）',kind:'short' as const,referenceAnswer:'說明要點'}]

test('mixed set is all-or-nothing: illegal option, missing/extra/duplicate child, zero-or-string wager, 513 code points all leave no receipt',async()=>{
 const f=await classroomFlow({questions:mixed,groups:['A']})
 try{
  await f.start();await f.openUnit('1')
  const device=async()=>f.responseCookie(await f.join('A'))
  const attempts:Record<string,unknown>[][]=[
   [choice('1（1）','zz',1),short('1（2）','理由')],
   [choice('1（1）','a',1)],
   [choice('1（1）','a',1),short('1（2）','理由'),short('1（2）','重複')],
   [choice('1（1）','a',1),short('1（2）','理由'),short('2','多一題')],
   [{questionNo:'1（1）',optionId:'a',wager:'1'},short('1（2）','理由')],
   [{questionNo:'1（1）',answerText:'甲',wager:1},short('1（2）','理由')],
   [choice('1（1）','a',1),short('1（2）','字'.repeat(513))],
   [choice('1（1）','a',1),short('1（2）','   ')],
  ]
  for(const answers of attempts){const r=await f.submit('A','1',answers,undefined,await device());expect(r.statusCode,JSON.stringify(answers).slice(0,80)).toBeGreaterThanOrEqual(400)}
  const [none]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM submission WHERE activity_id=?',params:[f.id],mode:'get'}])
  expect(none.n).toBe(0)
  // 512 code points (emoji counted once each) is the inclusive limit.
  const requestId=randomUUID(),ok=await f.submit('A','1',[choice('1（1）','a',0),short('1（2）','😀'.repeat(512),3)],requestId,await device())
  expect(ok.statusCode).toBe(200)
  // The same group on a second device cannot submit the unit again; the same request replays the receipt.
  expect((await f.submit('A','1',[choice('1（1）','b',1),short('1（2）','另一端')],undefined,await device())).json().code).toBe('UNIT_ALREADY_SUBMITTED')
  expect((await f.submit('A','1',[choice('1（1）','a',0),short('1（2）','😀'.repeat(512),3)],requestId,await device())).json()).toEqual(ok.json())
  // Oversized body beyond 64 KiB is refused by the transport.
  expect((await f.submit('A','1',[choice('1（1）','a',0),short('1（2）','x'.repeat(70_000))],undefined,await device())).statusCode).toBe(413)
 }finally{await f.close()}
},20000)

test('before close, student, public and history projections never contain the key, auto result or hidden scores; publication happens on close',async()=>{
 const f=await classroomFlow({questions:mixed,groups:['A','B'],publicScores:true})
 try{
  await f.start();await f.openUnit('1')
  await f.submit('A','1',[choice('1（1）','a',2),short('1（2）','理由',1)])
  const view=await f.studentView('A'),questions=(await f.req(`/student/activities/${f.id}/questions`,undefined,f.groups.get('A')!.cookie,'student')).json()
  const board=(await f.leaderboard('B')).json()
  const leaked=/correctOptionId|"status":"correct"|"status":"incorrect"|wagerScore":2|speedScore":4|referenceAnswer|甲是正解|說明要點/
  for(const body of [view,questions,board])expect(JSON.stringify(body)).not.toMatch(leaked)
  expect(board.rows.every((r:{totalScore:number})=>r.totalScore===0)).toBe(true)
  const before=board.publicVersion
  // The teacher sees the auto result only as an unscored preview.
  const teacher=await f.teacherView()
  expect(teacher.resultRevision).toBe(0)
  await f.closeUnit('1')
  const after=(await f.leaderboard('B')).json()
  expect(after.publicVersion).toBeGreaterThan(before)
  expect(after.rows.find((r:{groupName:string})=>r.groupName==='A')).toMatchObject({wagerScore:2,speedScore:4,totalScore:6})
  // Reference answers become visible to students only in results.
  expect(JSON.stringify((await f.req(`/student/activities/${f.id}/questions`,undefined,f.groups.get('A')!.cookie,'student')).json())).not.toContain('甲是正解')
  await f.end()
  expect(JSON.stringify((await f.req(`/student/activities/${f.id}/questions`,undefined,f.groups.get('A')!.cookie,'student')).json())).toContain('甲是正解')
  expect(JSON.stringify((await f.req(`/student/activities/${f.id}/questions`,undefined,f.groups.get('A')!.cookie,'student')).json())).not.toContain('correctOptionId')
 }finally{await f.close()}
},20000)
