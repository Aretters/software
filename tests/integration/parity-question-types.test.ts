import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short,options} from '../fixtures/enhancements/flow'

const multi=(questionNo:string,optionIds:string[],wager=0)=>({questionNo,optionIds,wager})

test('multiple choice: exact set match regardless of order, invalid sets rejected, answer text in option order',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1',kind:'multiple-choice',options,correctOptionIds:['a','c']}],groups:['A','B','C']})
 try{
  const teacherQuestions=(await f.req(f.base+'/questions',undefined,f.owner.cookie)).json().items
  expect(teacherQuestions[0]).toMatchObject({kind:'multiple-choice',correctOptionIds:['a','c']})
  await f.start();await f.openUnit('1')
  // Invalid sets are spread over groups to stay under the per-session submit rate.
  for(const [g,bad] of [['A',[]],['B',['a','a']],['C',['z']]] as const)expect((await f.submit(g,'1',[multi('1',[...bad],1)])).statusCode).toBe(400)
  expect((await f.submit('A','1',[multi('1',['c','a'],1)])).statusCode).toBe(200)
  expect((await f.submit('B','1',[multi('1',['a'],1)])).statusCode).toBe(200)
  expect((await f.submit('C','1',[multi('1',['a','b','c'],1)])).statusCode).toBe(200)
  // Before the unit closes students only see pending.
  expect((await f.studentView('A')).submissions[0].status).toBeUndefined()
  await f.closeUnit('1')
  expect(await f.totals()).toEqual({A:1+4,B:-1,C:-1})
  const [row]=await f.db.execute<[{answer_text:string}]>([{sql:"SELECT s.answer_text FROM submission s JOIN activity_group g ON g.activity_id=s.activity_id AND g.id=s.group_id WHERE s.activity_id=? AND g.display_name='A'",params:[f.id],mode:'get'}])
  expect(row.answer_text).toBe('甲、丙')
 }finally{await f.close()}
},30000)

test('multiple choice is edition 2 only and needs at least one valid correct option',async()=>{
 const old=await classroomFlow({questions:[{questionNo:'1'}],rules:false})
 try{
  const [a]=await old.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[old.id],mode:'get'}])
  expect((await old.req(old.base+'/questions',{questionNo:'2',unitId:'2',ordinal:1,content:'多選',kind:'multiple-choice',options,correctOptionIds:['a'],expectedRevision:a.revision,requestId:randomUUID()},old.owner.cookie)).statusCode).toBe(400)
 }finally{await old.close()}
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'}],rules:false})
 try{
  const [a]=await f.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  for(const keys of [[],['z'],['a','a']])expect((await f.req(f.base+'/questions',{questionNo:'2',unitId:'2',ordinal:1,content:'多選',kind:'multiple-choice',options,correctOptionIds:keys,expectedRevision:a.revision,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(400)
 }finally{await f.close()}
},30000)

test('a unit with wagering switched off only accepts 0 and the switch freezes at start',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A']})
 try{
  const off=await f.put(f.base+'/units/1/wager',{wagerEnabled:false,expectedRevision:await f.unitRevision('1'),requestId:randomUUID()})
  expect(off.statusCode).toBe(200)
  expect((await f.teacherView()).units.find((u:{id:string})=>u.id==='1').wagerEnabled).toBe(false)
  await f.start();await f.openUnit('1')
  expect((await f.submit('A','1',[short('1','a',2)])).statusCode).toBe(400)
  expect((await f.submit('A','1',[short('1','a',0)])).statusCode).toBe(200)
  await f.closeUnit('1');await f.judge('A','1','correct')
  expect(await f.totals()).toEqual({A:4})
  expect((await f.put(f.base+'/units/2/wager',{wagerEnabled:false,expectedRevision:await f.unitRevision('2'),requestId:randomUUID()})).statusCode).toBe(409)
 }finally{await f.close()}
},30000)

test('sequential lowest-score priority can be switched off: nobody waits',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A','B'],rules:false})
 try{
  expect((await f.rules({priorityEnabled:false})).statusCode).toBe(200)
  expect((await f.req(f.base+'/rules',undefined,f.owner.cookie)).json()).toMatchObject({rulesEdition:2,priorityEnabled:false})
  await f.start();await f.openUnit('1')
  await f.submit('A','1',[short('1','a',1)]);await f.closeUnit('1');await f.judge('A','1','correct')
  await f.openUnit('2')
  expect(await f.eligible('2')).toEqual([])
  expect((await f.submit('A','2',[short('2','a',0)])).statusCode).toBe(200)
 }finally{await f.close()}
},30000)

test('edition 1 rejects the 007 rule options',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'}],rules:false})
 try{expect((await f.rules({priorityEnabled:false})).statusCode).toBe(400)}finally{await f.close()}
},30000)

test('all mode can pair previous groups by name automatically at start; unmatched groups get no priority',async()=>{
 const previous=await classroomFlow({questions:[{questionNo:'1'}],groups:['甲組','乙組']})
 try{
  await previous.start();await previous.openUnit('1')
  await previous.submit('甲組','1',[short('1','錯',2)]);await previous.closeUnit('1');await previous.judge('甲組','1','incorrect');await previous.end()
  const source=await previous.teacherView()
  const next=(await previous.req('/teacher/activities',{name:'自動配對',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2},previous.owner.cookie)).json(),base=`/teacher/activities/${next.activityId}`
  const [a]=await previous.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[next.activityId],mode:'get'}])
  await previous.req(base+'/questions',{questionNo:'1',unitId:'1',ordinal:0,content:'題',kind:'short',expectedRevision:a.revision,requestId:randomUUID()},previous.owner.cookie)
  expect((await previous.put(base+'/rules',{openingMode:'all',priorityPolicy:'previous-final',previousActivityId:previous.id,previousResultRevision:source.resultRevision,previousAutoMatch:true,publicScoresEnabled:false,liveSheetEnabled:false,expectedRevision:0,requestId:randomUUID()})).statusCode).toBe(200)
  const join=async(name:string)=>previous.req('/student/activities/join',{activityCode:next.activityCode,groupName:name,groupPassword:'group-test-password',confirmCreate:true},undefined,'student')
  const first=(await join(' 甲組 ')).json().groupId;await join('乙組');await join('新組')
  expect((await previous.req(base+'/start',{},previous.owner.cookie)).statusCode).toBe(200)
  const [rows]=await previous.db.execute<[{group_id:string}[]]>([{sql:'SELECT group_id FROM unit_priority_group WHERE activity_id=?',params:[next.activityId],mode:'all'}])
  expect(rows.map(r=>r.group_id)).toEqual([first])
  const [mapped]=await previous.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM previous_group_mapping WHERE activity_id=?',params:[next.activityId],mode:'get'}])
  expect(mapped.n).toBe(2)
 }finally{await previous.close()}
},30000)
