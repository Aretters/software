import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {gradingHttp} from '../fixtures/enhancements/grading'

test('close → batch → undo: leaderboard, own report, report CSV and teacher CSV all show the same published version and values',async()=>{
 const f=await gradingHttp()
 try{
  const applied=await f.batch([0,1,2],'correct',0)
  expect(applied.statusCode).toBe(200)
  const snapshot=async()=>{
   const board=(await f.req(`/student/activities/${f.id}/leaderboard`,undefined,f.groups[1].cookie,'student')).json()
   const report=await f.req(`/student/activities/${f.id}/report`,undefined,f.groups[1].cookie,'student')
   const csv=(await f.req(`/student/activities/${f.id}/report.csv`,undefined,f.groups[1].cookie,'student')).body
   const teacherCsv=(await f.req(f.base+'/results.csv',undefined,f.owner.cookie)).body
   return {board,report:report.json(),header:report.headers['x-public-version'],csv,teacherCsv}
  }
  const first=await snapshot()
  // Receipt order A,B,C all correct: A 3+4, B wager 0 still earns speed 2, C 2+1.
  expect(first.board.rows.find((r:{groupName:string})=>r.groupName==='B')).toMatchObject({wagerScore:0,speedScore:2,totalScore:2})
  expect(first.report.publicVersion).toBe(first.board.publicVersion);expect(first.header).toBe(String(first.board.publicVersion))
  expect(first.csv).toContain(`,0,2,2,,${first.board.publicVersion}`)
  expect(first.teacherCsv).toContain('B')
  await f.req(f.base+`/grading-batches/${applied.json().batchId}/undo`,{expectedBatchRevision:0,requestId:randomUUID()},f.owner.cookie)
  const second=await snapshot()
  expect(second.board.publicVersion).toBeGreaterThan(first.board.publicVersion)
  expect(second.board.rows.every((r:{totalScore:number})=>r.totalScore===0)).toBe(true)
  expect(second.csv).toContain(`,${second.board.publicVersion}`);expect(second.report.publicVersion).toBe(second.board.publicVersion)
 }finally{await f.close()}
},20000)

test('reference answers are public only in results; outsiders and other groups get no data in their errors',async()=>{
 const f=await gradingHttp(false)
 try{
  await f.put(f.base+'/questions/'+encodeURIComponent('1（1）')+'/reference',{referenceAnswer:'標準答案XYZ',expectedRevision:0,requestId:randomUUID()})
  const own=async()=>(await f.req(`/student/activities/${f.id}/questions`,undefined,f.groups[0].cookie,'student')).body
  expect(await own()).not.toContain('標準答案XYZ')
  expect((await f.req(`/student/activities/${f.id}/report`,undefined,f.groups[0].cookie,'student')).statusCode).toBe(409)
  await f.req(f.base+'/end',{},f.owner.cookie)
  expect(await own()).toContain('標準答案XYZ')
  const report=(await f.req(`/student/activities/${f.id}/report`,undefined,f.groups[0].cookie,'student')).json()
  expect(report.rows.map((r:{answerText:string})=>r.answerText)).toEqual(['答案A','原因A'])
  // Another teacher and an anonymous request learn nothing about the answers.
  for(const response of [await f.req(f.base+'/results.csv',undefined,f.other.cookie),await f.req(`/student/activities/${f.id}/report`,undefined,undefined,'student')]){
   expect(response.statusCode).toBeGreaterThanOrEqual(401);expect(response.body).not.toMatch(/答案[A-E]|標準答案/)
  }
 }finally{await f.close()}
},20000)
