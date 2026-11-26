import {test,expect} from 'vitest'
import {classroomFlow,short} from '../fixtures/enhancements/flow'

const group=[{questionNo:'1（1）',unitId:'1'},{questionNo:'1（2）',unitId:'1'}]

test('edition 2 scores a question group as one unit: the comparison document example gives −3, the fastest fully correct group gets 4',async()=>{
 const f=await classroomFlow({edition:2,questions:group,groups:['甲','乙']})
 try{
  expect((await f.teacherView()).rulesEdition).toBe(2)
  await f.start();await f.openUnit('1')
  // A unit carries one wager: different wagers inside one unit are rejected.
  expect((await f.submit('甲','1',[short('1（1）','對',3),short('1（2）','錯',2)])).statusCode).toBe(400)
  expect((await f.submit('甲','1',[short('1（1）','對',3),short('1（2）','錯',3)])).statusCode).toBe(200)
  expect((await f.submit('乙','1',[short('1（1）','對',2),short('1（2）','對',2)])).statusCode).toBe(200)
  await f.closeUnit('1')
  await f.judge('甲','1（1）','correct');await f.judge('甲','1（2）','incorrect')
  await f.judge('乙','1（1）','correct');await f.judge('乙','1（2）','correct')
  expect(await f.totals()).toEqual({甲:-3,乙:6})
  // The unit has one winner, shown on every member question.
  const view=await f.teacherView()
  expect(view.resolvedResults.map((r:{questionNo:string;winner:string|null})=>[r.questionNo,r.winner])).toEqual([['1（1）','乙'],['1（2）','乙']])
  // Scores live on the head question only; the second member carries zero.
  const [rows]=await f.db.execute<[{question_no:string;wager_score:number;speed_score:number}[]]>([{sql:"SELECT s.question_no,s.wager_score,s.speed_score FROM score_component_state s JOIN activity_group g ON g.activity_id=s.activity_id AND g.id=s.group_id WHERE s.activity_id=? AND g.display_name='乙' ORDER BY s.question_no",params:[f.id],mode:'all'}])
  expect(rows).toEqual([{question_no:'1（1）',wager_score:2,speed_score:4},{question_no:'1（2）',wager_score:0,speed_score:0}])
  // Correcting 甲's second answer makes 甲 the fastest fully correct unit: 3+4 and 乙 drops to the 2-point slot.
  await f.judge('甲','1（2）','correct')
  expect(await f.totals()).toEqual({甲:7,乙:4})
 }finally{await f.close()}
},30000)

test('edition 2 gives a later fully correct unit a provisional 4／2／1 while an earlier unit is pending, then re-ranks (OpenSpec parity)',async()=>{
 const f=await classroomFlow({edition:2,questions:group,groups:['甲','乙']})
 try{
  await f.start();await f.openUnit('1')
  await f.submit('甲','1',[short('1（1）','a',1),short('1（2）','b',1)])
  await f.submit('乙','1',[short('1（1）','a',2),short('1（2）','b',2)])
  await f.closeUnit('1')
  await f.judge('甲','1（1）','correct')
  await f.judge('乙','1（1）','correct');await f.judge('乙','1（2）','correct')
  // 甲 is still pending: 乙 is provisionally first (2 wager + 4 speed), flagged as provisional.
  expect(await f.totals()).toEqual({甲:0,乙:6})
  const view=await f.teacherView()
  expect(view.resolvedResults[0].state).toBe('pending')
  const [head]=await f.db.execute<[{provisional_reason:string|null}]>([{sql:"SELECT s.provisional_reason FROM score_component_state s JOIN activity_group g ON g.activity_id=s.activity_id AND g.id=s.group_id WHERE s.activity_id=? AND g.display_name='乙' AND s.question_no='1（1）'",params:[f.id],mode:'get'}])
  expect(head.provisional_reason).toBe('earlier-pending')
  await f.judge('甲','1（2）','correct')
  expect(await f.totals()).toEqual({甲:5,乙:4})
 }finally{await f.close()}
},30000)

test('edition 1 activities keep per-question wagers and per-question speed ranks',async()=>{
 const f=await classroomFlow({questions:group,groups:['甲']})
 try{
  expect((await f.teacherView()).rulesEdition).toBe(1)
  await f.start();await f.openUnit('1')
  expect((await f.submit('甲','1',[short('1（1）','對',3),short('1（2）','對',1)])).statusCode).toBe(200)
  await f.closeUnit('1');await f.judge('甲','1（1）','correct');await f.judge('甲','1（2）','correct')
  expect(await f.totals()).toEqual({甲:3+4+1+4})
 }finally{await f.close()}
},30000)
