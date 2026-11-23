import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'

test('reload and reconnect keep submission and ledger counts and the original order; a retried intent never adds a receipt',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1（1）',unitId:'1'},{questionNo:'1（2）',unitId:'1'}],groups:['A','B']})
 try{
  await f.start();await f.openUnit('1')
  const requestId=randomUUID(),answers=[short('1（1）','甲',1),short('1（2）','乙',0)]
  const first=await f.submit('A','1',answers,requestId)
  await f.submit('B','1',[short('1（1）','丙',2),short('1（2）','丁',0)])
  const counts=async()=>(await f.db.execute<[{s:number;r:number;seq:string}]>([{sql:"SELECT (SELECT COUNT(*) FROM submission WHERE activity_id=?) AS s,(SELECT COUNT(*) FROM batch_receipt WHERE activity_id=?) AS r,(SELECT group_concat(receipt_seq) FROM (SELECT receipt_seq FROM submission WHERE activity_id=? ORDER BY receipt_seq)) AS seq",params:[f.id,f.id,f.id],mode:'get'}]))[0]
  const before=await counts()
  // The page reloads (same device) and reconnects from a second device of the same group: both replay the same intent.
  const reconnect=f.responseCookie(await f.join('A'))
  expect((await f.submit('A','1',answers,requestId)).json()).toEqual(first.json())
  expect((await f.submit('A','1',answers,requestId,reconnect)).json()).toEqual(first.json())
  // A different intent from the reconnected device is refused instead of replacing the accepted answer.
  // (Each attempt uses its own device; one device may send at most two answers per two seconds.)
  const device=async()=>f.responseCookie(await f.join('A'))
  expect((await f.submit('A','1',[short('1（1）','改答',3),short('1（2）','乙',0)],undefined,await device())).json().code).toBe('UNIT_ALREADY_SUBMITTED')
  expect((await f.submit('A','1',[short('1（1）','改答',3),short('1（2）','乙',0)],requestId,await device())).json().code).toBe('REQUEST_CONFLICT')
  expect(await counts()).toEqual(before)
  // The reconnected view shows the accepted answers so the page can lock and drop its draft.
  const view=(await f.req(`/student/activities/${f.id}/view`,undefined,reconnect,'student')).json()
  expect(view.submissions.map((s:{answerText:string})=>s.answerText)).toEqual(['甲','乙'])
  await f.closeUnit('1')
  // Closed: a stale draft can no longer be sent.
  expect((await f.submit('A','1',answers,randomUUID(),await device())).statusCode).toBe(409)
 }finally{await f.close()}
},20000)
