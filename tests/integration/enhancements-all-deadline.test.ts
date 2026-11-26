import {seedHistoricalActivity} from '../fixtures/activity-history'
import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'
import {tokenHash} from '../../apps/server/src/auth/session'
import {DeadlineScheduler} from '../../apps/server/src/activity/deadline-scheduler'
import {ReceiveQueue} from '../../apps/server/src/admission/fifo'

const hashOf=(cookie:string)=>tokenHash(cookie.split('=')[1])

test('all mode opens every unit in one transaction with one opening time and one shared deadline; end closes all exactly once',async()=>{
 const f=await classroomFlow({opening:'all',priority:'none',questions:[{questionNo:'1'},{questionNo:'2（1）',unitId:'2'},{questionNo:'2（2）',unitId:'2'},{questionNo:'3'}],groups:['A','B']})
 try{
  await f.put(f.base+'/timer',{durationSeconds:120,expectedRevision:(await f.teacherView()).activityRevision,requestId:randomUUID()})
  expect((await f.start()).statusCode).toBe(200)
  const [units]=await f.db.execute<[{status:string;opened:number;until:number}[]]>([{sql:'SELECT status,opened_at AS opened,priority_until AS until FROM question_unit WHERE activity_id=? ORDER BY ordinal',params:[f.id],mode:'all'}])
  expect(units.every(u=>u.status==='open'&&u.opened===units[0].opened&&u.until===units[0].opened)).toBe(true)
  const [a]=await f.db.execute<[{deadline:number;opened:number}]>([{sql:'SELECT deadline_at AS deadline,opened_at AS opened FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect(a.deadline-a.opened).toBe(120_000)
  // Units cannot be re-opened in all mode; any open unit may be answered.
  expect((await f.openUnit('1')).statusCode).toBe(409)
  expect((await f.submit('A','3',[short('3','先答第三題')])).statusCode).toBe(200)
  expect((await f.submit('A','2',[short('2（1）','甲'),short('2（2）','乙')])).statusCode).toBe(200)
  // A single unit may be closed while the rest stay open.
  expect((await f.closeUnit('3')).statusCode).toBe(200)
  expect((await f.submit('B','3',[short('3','太晚')])).statusCode).toBe(409)
  expect((await f.end()).statusCode).toBe(200)
  const [after]=await f.db.execute<[{n:number}]>([{sql:"SELECT COUNT(*) AS n FROM question_unit WHERE activity_id=? AND status='closed'",params:[f.id],mode:'get'}])
  expect(after.n).toBe(3)
  const published=async()=>(await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM published_unit_state WHERE activity_id=?',params:[f.id],mode:'get'}]))[0].n
  expect(await published()).toBe(3)
  const revision=(await f.teacherView()).resultRevision
  await f.end()
  expect([await published(),(await f.teacherView()).resultRevision]).toEqual([3,revision])
 }finally{await f.close()}
},20000)

test('deadline: 1 ms before is accepted, exactly at and after are rejected, for submit and close alike',async()=>{
 const f=await classroomFlow({opening:'all',priority:'none',questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A','B','C']})
 try{
  await f.put(f.base+'/timer',{durationSeconds:60,expectedRevision:(await f.teacherView()).activityRevision,requestId:randomUUID()})
  await f.start()
  const [a]=await f.db.execute<[{deadline:number}]>([{sql:'SELECT deadline_at AS deadline FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  const submit=(group:string,time:number)=>f.db.operation('batch-submit',{id:f.id,unitId:'1',requestId:randomUUID(),answers:[short('1','答')],group:f.groups.get(group)!.id,time,studentActor:hashOf(f.groups.get(group)!.cookie)})
  await expect(submit('A',a.deadline-1)).resolves.toMatchObject({accepted:true})
  await expect(submit('B',a.deadline)).rejects.toThrow('DEADLINE_REACHED')
  await expect(submit('C',a.deadline+1)).rejects.toThrow('DEADLINE_REACHED')
  const actor=(await f.db.execute<[{teacher_id:string;token_hash:string}]>([{sql:"SELECT teacher_id,token_hash FROM session WHERE role='teacher' AND teacher_id=(SELECT owner_teacher_id FROM activity WHERE id=?)",params:[f.id],mode:'get'}]))[0]
  await expect(f.db.operation('unit-close',{id:f.id,unitId:'2',expectedRevision:1,requestId:randomUUID(),time:a.deadline,actor})).rejects.toThrow('DEADLINE_REACHED')
 }finally{await f.close()}
},20000)

test('expire racing a manual end settles once; a restart sweep converges an overdue activity before serving',async()=>{
 const f=await classroomFlow({opening:'all',priority:'none',questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A']})
 try{
  await f.put(f.base+'/timer',{durationSeconds:5,expectedRevision:(await f.teacherView()).activityRevision,requestId:randomUUID()})
  await f.start()
  await f.submit('A','1',[short('1','答',2)])
  const [a]=await f.db.execute<[{deadline:number}]>([{sql:'SELECT deadline_at AS deadline FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect(await f.db.operation('expire',{id:f.id,time:a.deadline-1})).toBe(false)
  const actor=(await f.db.execute<[{teacher_id:string;token_hash:string}]>([{sql:"SELECT teacher_id,token_hash FROM session WHERE role='teacher' AND teacher_id=(SELECT owner_teacher_id FROM activity WHERE id=?)",params:[f.id],mode:'get'}]))[0]
  const results=await Promise.all([f.db.operation('expire',{id:f.id,time:a.deadline}),f.db.operation('end',{id:f.id,time:a.deadline+1,actor})])
  expect(results.filter(Boolean)).toHaveLength(1)
  const [after]=await f.db.execute<[{phase:string;closed:number}]>([{sql:'SELECT phase,closed_at AS closed FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect(after.phase).toBe('results')
  // A second sweep after "restart" finds nothing more to do.
  const scheduler=new DeadlineScheduler(f.db,new ReceiveQueue(),()=>a.deadline+10_000)
  await scheduler.sweep()
  const [again]=await f.db.execute<[{closed:number}]>([{sql:'SELECT closed_at AS closed FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect(again.closed).toBe(after.closed)
  await scheduler.stop()
 }finally{await f.close()}
},20000)

test('an empty 006 activity cannot start, and old extended activities still refuse a second open unit',async()=>{
 const f=await classroomFlow({questions:[],rules:false})
 try{
  const started=await f.start()
  expect([started.statusCode,started.json().code]).toEqual([400,'INVALID_QUESTION'])
  const legacy=await seedHistoricalActivity(f.db,f.owner.cookie,{name:'舊',requestId:randomUUID()})
  await f.db.execute([{sql:"INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL),(?,'2','2',NULL,0,1,1,NULL)",params:[legacy.activityId,legacy.activityId]}],true)
  await f.req('/student/activities/join',{activityCode:legacy.activityCode,groupName:'甲'},undefined,'student')
  await f.req(`/teacher/activities/${legacy.activityId}/start`,{},f.owner.cookie)
  expect((await f.req(`/teacher/activities/${legacy.activityId}/units/open`,{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(200)
  expect((await f.req(`/teacher/activities/${legacy.activityId}/units/open`,{unitId:'2',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(409)
 }finally{await f.close()}
},20000)
