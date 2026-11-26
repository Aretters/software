import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'

test.each(['sequential','all'] as const)('new fixed2 lifecycle, atomic whole-unit wager, public results and deletion replay boundary (%s)',async opening=>{
 const f=await classroomFlow({edition:2,opening,questions:[{questionNo:'1（1）'},{questionNo:'1（2）'}],groups:['A','B']})
 try{
  expect((await f.teacherView()).rulesEdition).toBe(2)
  expect((await f.start()).statusCode).toBe(200)
  // Both modes: start opens unit 1 (sequential edition 2 opens the first question automatically).
  expect((await f.teacherView()).units[0].status).toBe('open')
  expect((await f.submit('A','1',[short('1（1）','A',3)])).statusCode).toBe(400)
  expect((await f.submit('A','1',[short('1（1）','A',3),short('1（2）','A',2)])).statusCode).toBe(400)
  await new Promise(resolve=>setTimeout(resolve,1050))
  expect((await f.submit('A','1',[short('1（1）','A',3),short('1（2）','A',3)])).statusCode).toBe(200)
  expect((await f.submit('B','1',[short('1（1）','B',1),short('1（2）','B',1)])).statusCode).toBe(200)
  await f.closeUnit('1');await f.judge('A','1（1）','incorrect');await f.judge('A','1（2）','incorrect');await f.judge('B','1（1）','correct');await f.judge('B','1（2）','correct')
  expect(await f.totals()).toMatchObject({A:-3,B:5})
  await f.end()
  const view=await f.teacherView();expect(view.results.every((q:{groupName:string})=>q.groupName==='B')).toBe(true)
  const [op]=await f.db.execute<[{request_id:string;name:string}]>([{sql:'SELECT request_id,name FROM create_operation WHERE activity_id=?',params:[f.id],mode:'get'}])
  const removed=await f.entries.teacher.inject({method:'DELETE',url:f.base,payload:{confirmName:op.name,requestId:randomUUID()},headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173',cookie:f.owner.cookie}})
  expect(removed.statusCode,removed.body).toBe(200)
  const newOne=await f.req('/teacher/activities',{name:op.name,requestId:op.request_id},f.owner.cookie)
  expect(newOne.statusCode).toBe(201);expect(newOne.json().activityId).not.toBe(f.id);expect(newOne.json().rulesEdition).toBe(2)
 }finally{await f.close()}
},20000)
