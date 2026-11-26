import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'

async function timed(){
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A','B']})
 const [a]=await f.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[f.id],mode:'get'}])
 expect((await f.put(f.base+'/timer',{durationSeconds:30,expectedRevision:a.revision,requestId:randomUUID()})).statusCode).toBe(200)
 return f
}

test('sequential edition 2 restarts the countdown for every unit; expiry closes the unit and the last expiry ends the activity once',async()=>{
 const f=await timed()
 try{
  await f.start()
  const [activity]=await f.db.execute<[{deadline_at:number|null}]>([{sql:'SELECT deadline_at FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect(activity.deadline_at).toBeNull()
  await f.openUnit('1')
  const [u1]=await f.db.execute<[{opened_at:number;deadline_at:number}]>([{sql:"SELECT opened_at,deadline_at FROM question_unit WHERE activity_id=? AND id='1'",params:[f.id],mode:'get'}])
  expect(u1.deadline_at-u1.opened_at).toBe(30000)
  expect((await f.submit('A','1',[short('1','a',1)])).statusCode).toBe(200)
  // Move the deadline into the past: answers are refused and the scheduler-side expiry closes the unit.
  await f.setTime("UPDATE question_unit SET deadline_at=? WHERE activity_id=? AND id='1'",[Date.now()-1,f.id])
  expect((await f.submit('B','1',[short('1','b',1)])).statusCode).toBe(409)
  expect(await f.db.operation('expire-unit',{id:f.id,unitId:'1',time:Date.now()})).toBe(true)
  expect(await f.db.operation('expire-unit',{id:f.id,unitId:'1',time:Date.now()})).toBe(false)
  let view=await f.teacherView()
  expect([view.phase,view.units.map((u:{status:string})=>u.status)]).toEqual(['answer',['closed','pending']])
  await f.openUnit('2')
  const [u2]=await f.db.execute<[{opened_at:number;deadline_at:number}]>([{sql:"SELECT opened_at,deadline_at FROM question_unit WHERE activity_id=? AND id='2'",params:[f.id],mode:'get'}])
  expect(u2.deadline_at-u2.opened_at).toBe(30000)
  await f.setTime("UPDATE question_unit SET deadline_at=? WHERE activity_id=? AND id='2'",[Date.now()-1,f.id])
  expect(await f.db.operation('expire-unit',{id:f.id,unitId:'2',time:Date.now()})).toBe(true)
  view=await f.teacherView()
  expect(view.phase).toBe('results')
 }finally{await f.close()}
},30000)

test('top five shows rank, group name and published total only, for students and teachers',async()=>{
 const names=['A','B','C','D','E','F']
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'}],groups:names})
 try{
  await f.start();await f.openUnit('1')
  await f.submit('F','1',[short('1','f',3)]);await f.closeUnit('1');await f.judge('F','1','correct')
  for(const res of [await f.req(`/student/activities/${f.id}/top-five`,undefined,f.groups.get('A')!.cookie,'student'),await f.req(f.base+'/top-five',undefined,f.owner.cookie)]){
   expect(res.statusCode).toBe(200)
   const body=res.json()
   expect(body.rows).toHaveLength(5)
   expect(body.rows[0]).toEqual({rank:1,groupName:'F',totalScore:7})
   expect(Object.keys(body.rows[1]).sort()).toEqual(['groupName','rank','totalScore'])
  }
 }finally{await f.close()}
},30000)

test('student channel: answer phase only, signed with the verified group, request ids deduplicate, cleared when the activity ends',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'}],groups:['A','B']})
 const chat=(group:string,body?:object)=>f.req(`/student/activities/${f.id}/chat`,body,f.groups.get(group)!.cookie,'student')
 try{
  expect((await chat('A',{requestId:randomUUID(),body:'太早了'})).json().code).toBe('CHAT_CLOSED')
  // One message per second per session.
  expect((await chat('A',{requestId:randomUUID(),body:'太快了'})).statusCode).toBe(429)
  await new Promise(r=>setTimeout(r,1100))
  await f.start()
  const requestId=randomUUID()
  const first=await chat('A',{requestId,body:'  大家好  '})
  expect(first.statusCode).toBe(200)
  expect(first.json()).toMatchObject({groupName:'A',body:'大家好'})
  await new Promise(r=>setTimeout(r,1100))
  expect((await chat('A',{requestId,body:'大家好'})).json().messageId).toBe(first.json().messageId)
  await new Promise(r=>setTimeout(r,1100))
  expect((await chat('A',{requestId,body:'改內容'})).statusCode).toBe(409)
  expect((await chat('B',{requestId:randomUUID(),body:'x'.repeat(501)})).statusCode).toBe(400)
  const list=(await chat('B')).json()
  expect(list).toEqual({open:true,messages:[{messageId:first.json().messageId,groupName:'A',body:'大家好',createdAt:first.json().createdAt}]})
  expect((await f.req(f.base+'/chat',undefined,f.owner.cookie)).statusCode).toBe(404)
  await f.end()
  expect((await chat('B')).json()).toEqual({open:false,messages:[]})
 }finally{await f.close()}
},30000)

test('the owner deletes an activity after typing its name; every scoped row disappears and other teachers cannot',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1',kind:'single-choice',options:[{optionId:'a',text:'甲'},{optionId:'b',text:'乙'}],correctOptionId:'a'}],groups:['A','B']})
 const remove=(body:object,cookie=f.owner.cookie)=>f.entries.teacher.inject({method:'DELETE',url:f.base,payload:body,headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173',cookie}})
 try{
  await f.start();await f.openUnit('1')
  await f.submit('A','1',[{questionNo:'1',optionId:'a',wager:2}]);await f.submit('B','1',[{questionNo:'1',optionId:'b',wager:1}])
  await f.closeUnit('1');await f.end()
  // Confirmation window (OpenSpec parity): without confirmed:true nothing is deleted.
  expect((await remove({requestId:randomUUID(),confirmed:false})).json().code).toBe('CONFIRM_REQUIRED')
  expect((await remove({requestId:randomUUID(),confirmed:true},f.other.cookie)).statusCode).toBe(404)
  const done=await remove({requestId:randomUUID(),confirmed:true})
  expect(done.statusCode).toBe(200)
  const [tables]=await f.db.execute<[{name:string}[]]>([{sql:"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",params:[],mode:'all'}])
  for(const {name} of tables){
   const [cols]=await f.db.execute<[{name:string}[]]>([{sql:`SELECT name FROM pragma_table_info('${name}')`,params:[],mode:'all'}])
   if(!cols.some(c=>c.name==='activity_id'))continue
   const [left]=await f.db.execute<[{n:number}]>([{sql:`SELECT COUNT(*) AS n FROM "${name}" WHERE activity_id=?`,params:[f.id],mode:'get'}])
   expect([name,left.n]).toEqual([name,0])
  }
  const [activity]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect(activity.n).toBe(0)
  expect((await f.req(f.base+'/view',undefined,f.owner.cookie)).statusCode).toBe(404)
 }finally{await f.close()}
},30000)

test('after-close sync writes "answer（group）" only for closed questions, follows the fallback, restores the baseline and honours the teacher answer',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'},{questionNo:'2'}],groups:['甲','乙']})
 const desired=async(questionNo:string)=>{const [row]=await f.db.execute<[{v:string}|undefined]>([{sql:'SELECT desired_value_json AS v FROM display_selection WHERE activity_id=? AND question_no=?',params:[f.id,questionNo],mode:'get'}]);return row?JSON.parse(row.v):undefined}
 try{
  await f.setTime("UPDATE activity SET spreadsheet_id='sheet-1',sheet_id=0,sheet_title='學習單' WHERE id=?",[f.id])
  await f.setTime("UPDATE question SET sheet_id=0,target_row=CASE question_no WHEN '1' THEN 4 ELSE 5 END,target_col=6,baseline_cell='\"（1）\"' WHERE activity_id=?",[f.id])
  await f.setTime('UPDATE activity_rules SET live_sheet_enabled=1,sync_after_close=1 WHERE activity_id=?',[f.id])
  await f.setTime("INSERT INTO sheet_destination_reservation VALUES ('sheet-1',0,?,1,?,NULL)",[f.id,Date.now()])
  await f.start();await f.openUnit('1')
  await f.submit('甲','1',[short('1','甲答',1)]);await f.submit('乙','1',[short('1','乙答',1)])
  expect(await desired('1')).toBeUndefined()
  await f.closeUnit('1')
  expect(await desired('1')).toBe('甲答（甲）')
  expect(await desired('2')).toBeUndefined()
  await f.judge('甲','1','incorrect')
  expect(await desired('1')).toBe('乙答（乙）')
  await f.judge('乙','1','incorrect')
  expect(await desired('1')).toBe('（1）')
  // Teacher answer override needs a saved reference answer.
  const revision=async()=>{const [d]=await f.db.execute<[{r:number}]>([{sql:"SELECT definition_revision AS r FROM question_definition WHERE activity_id=? AND question_no='1'",params:[f.id],mode:'get'}]);return d.r}
  expect((await f.put(f.base+'/questions/1/sheet-reference',{useReference:true,expectedRevision:await revision(),requestId:randomUUID()})).json().code).toBe('REFERENCE_REQUIRED')
  expect((await f.put(f.base+'/questions/1/reference',{referenceAnswer:'標準答案',expectedRevision:await revision(),requestId:randomUUID()})).statusCode).toBe(200)
  expect((await f.put(f.base+'/questions/1/sheet-reference',{useReference:true,expectedRevision:await revision(),requestId:randomUUID()})).statusCode).toBe(200)
  expect(await desired('1')).toBe('標準答案（老師答案）')
  expect((await f.put(f.base+'/questions/1/sheet-reference',{useReference:false,expectedRevision:await revision(),requestId:randomUUID()})).statusCode).toBe(200)
  expect(await desired('1')).toBe('（1）')
  // Edition 2 students see the reference answer once the question has closed.
  const studentQuestions=(await f.req(`/student/activities/${f.id}/questions`,undefined,f.groups.get('甲')!.cookie,'student')).json().items
  expect(studentQuestions[0].referenceAnswer).toBe('標準答案')
 }finally{await f.close()}
},30000)

test('deletion edge cases: preparing activities delete, an unknown write blocks deletion, a preparing successor loses its previous source',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'}],groups:['A']})
 const remove=(base:string,name:string)=>f.entries.teacher.inject({method:'DELETE',url:base,payload:{requestId:randomUUID(),confirmed:Boolean(name)},headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173',cookie:f.owner.cookie}})
 try{
  await f.start();await f.openUnit('1');await f.closeUnit('1');await f.end()
  // A preparing successor that chose this activity as its previous source.
  const next=(await f.req('/teacher/activities',{name:'下一場',requestId:randomUUID(),rulesVersion:'classroom-v1',rulesEdition:2},f.owner.cookie)).json()
  const source=await f.teacherView()
  expect((await f.put(`/teacher/activities/${next.activityId}/rules`,{openingMode:'all',priorityPolicy:'previous-final',previousActivityId:f.id,previousResultRevision:source.resultRevision,previousAutoMatch:true,publicScoresEnabled:false,liveSheetEnabled:false,expectedRevision:0,requestId:randomUUID()})).statusCode).toBe(200)
  // An unknown Google write keeps its protection: deletion is refused.
  await f.setTime("INSERT INTO verified_export(operation_id,activity_id,fence,result_revision,target_digest,lease_expires_at,status,request_id,request_digest,created_at) VALUES ('op-1',?,1,0,?,0,'unknown','r','d',0)",[f.id,'0'.repeat(64)])
  expect((await remove(f.base,'006串接測試')).json().code).toBe('EXPORT_IN_PROGRESS')
  await f.setTime("UPDATE verified_export SET status='failed' WHERE operation_id='op-1'",[])
  expect((await remove(f.base,'006串接測試')).statusCode).toBe(200)
  const [rules]=await f.db.execute<[{priority_policy:string;previous_activity_id:string|null}]>([{sql:'SELECT priority_policy,previous_activity_id FROM activity_rules WHERE activity_id=?',params:[next.activityId],mode:'get'}])
  expect(rules).toEqual({priority_policy:'none',previous_activity_id:null})
  // A preparing activity deletes too.
  expect((await remove(`/teacher/activities/${next.activityId}`,'下一場')).statusCode).toBe(200)
 }finally{await f.close()}
},30000)

test('manual close and unit expiry race: whichever runs first closes the unit, the other is a no-op',async()=>{
 const f=await timed()
 try{
  await f.start();await f.openUnit('1')
  await f.setTime("UPDATE question_unit SET deadline_at=? WHERE activity_id=? AND id='1'",[Date.now()-1,f.id])
  expect((await f.closeUnit('1')).statusCode).toBe(200)
  expect(await f.db.operation('expire-unit',{id:f.id,unitId:'1',time:Date.now()})).toBe(false)
  const [published]=await f.db.execute<[{n:number}]>([{sql:"SELECT COUNT(*) AS n FROM published_unit_state WHERE activity_id=? AND unit_id='1'",params:[f.id],mode:'get'}])
  expect(published.n).toBe(1)
 }finally{await f.close()}
},30000)

test('question group Sheets sync follows whole submissions: one wrong member replaces every member, none left restores all, undo re-selects the group (OpenSpec f336010)',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1（1）',unitId:'1'},{questionNo:'1（2）',unitId:'1'},{questionNo:'2'}],groups:['甲','乙']})
 const desired=async(questionNo:string)=>{const [row]=await f.db.execute<[{v:string}|undefined]>([{sql:'SELECT desired_value_json AS v FROM display_selection WHERE activity_id=? AND question_no=?',params:[f.id,questionNo],mode:'get'}]);return row?JSON.parse(row.v):undefined}
 const cells=async()=>[await desired('1（1）'),await desired('1（2）')]
 try{
  await f.setTime("UPDATE activity SET spreadsheet_id='sheet-1',sheet_id=0,sheet_title='學習單' WHERE id=?",[f.id])
  await f.setTime("UPDATE question SET sheet_id=0,target_row=CASE question_no WHEN '1（1）' THEN 4 WHEN '1（2）' THEN 5 ELSE 6 END,target_col=6,baseline_cell=CASE question_no WHEN '1（1）' THEN '\"（1）\"' WHEN '1（2）' THEN '\"（2）\"' ELSE '\"2\"' END WHERE activity_id=?",[f.id])
  await f.setTime('UPDATE activity_rules SET live_sheet_enabled=1,sync_after_close=1 WHERE activity_id=?',[f.id])
  await f.setTime("INSERT INTO sheet_destination_reservation VALUES ('sheet-1',0,?,1,?,NULL)",[f.id,Date.now()])
  await f.start();await f.openUnit('1')
  await f.submit('甲','1',[short('1（1）','a1',1),short('1（2）','a2',1)])
  await f.submit('乙','1',[short('1（1）','b1',1),short('1（2）','b2',1)])
  await f.closeUnit('1')
  expect(await cells()).toEqual(['a1（甲）','a2（甲）'])
  // Only 甲's first member is wrong: both cells switch to 乙's submission.
  await f.judge('甲','1（1）','incorrect')
  expect(await cells()).toEqual(['b1（乙）','b2（乙）'])
  // 乙's second member is wrong too (batch): no qualifying submission, both cells restore the imported values.
  const [j]=await f.db.execute<[{revision:number}]>([{sql:"SELECT revision FROM judgment WHERE activity_id=? AND group_id=? AND question_no='1（2）'",params:[f.id,f.groups.get('乙')!.id],mode:'get'}])
  const batch=(await f.req(f.base+'/grading-batches',{questionNo:'1（2）',status:'incorrect',targets:[{groupId:f.groups.get('乙')!.id,expectedJudgmentRevision:j.revision}],requestId:randomUUID()},f.owner.cookie)).json()
  expect(await cells()).toEqual(['（1）','（2）'])
  // Undo re-selects by the original receipt order: 乙 again for every member.
  expect((await f.req(f.base+'/grading-batches/'+batch.batchId+'/undo',{expectedBatchRevision:0,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(200)
  expect(await cells()).toEqual(['b1（乙）','b2（乙）'])
  await f.judge('甲','1（1）','correct')
  expect(await cells()).toEqual(['a1（甲）','a2（甲）'])
 }finally{await f.close()}
},30000)
