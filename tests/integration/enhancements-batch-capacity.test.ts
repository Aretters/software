import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {gradingHttp} from '../fixtures/enhancements/grading'
import {classroomHttp} from '../fixtures/enhancements/http'

test('batch accepts 1000 real targets (OpenSpec parity) but rejects 1001, oversized input, untrusted fields and unauthorized access atomically',async()=>{
 const f=await gradingHttp(false)
 try{
  const extra=Array.from({length:995},(_,i)=>({id:'capacity-'+i,seq:11+i}))
  await f.db.execute(extra.flatMap(g=>[
   {sql:'INSERT INTO activity_group VALUES (?,?,?,?)',params:[f.id,g.id,g.id,g.id]},
   {sql:"INSERT INTO submission VALUES (?,?,'1（1）','容量測試',1,?,0)",params:[f.id,g.id,g.seq]},
   {sql:"INSERT INTO judgment(activity_id,group_id,question_no) VALUES (?,?,'1（1）')",params:[f.id,g.id]},
   {sql:"INSERT INTO score_component_state(activity_id,group_id,question_no) VALUES (?,?,'1（1）')",params:[f.id,g.id]}
  ]),true)
  const targets=[...f.groups,...extra].map(g=>({groupId:g.id,expectedJudgmentRevision:0})),path=f.base+'/grading-batches',body={questionNo:'1（1）',status:'correct',targets,requestId:randomUUID()}
  expect((await f.req(path,{...body,targets:[...targets,{groupId:'extra',expectedJudgmentRevision:0}]},f.owner.cookie)).statusCode).toBe(400)
  expect((await f.req(path,{...body,targets:[{...targets[0],score:999}]},f.owner.cookie)).statusCode).toBe(400)
  expect((await f.req(path,{...body,actor:f.owner},f.owner.cookie)).statusCode).toBe(400)
  expect((await f.req(path,body)).statusCode).toBe(401)
  expect((await f.req(path,body,f.other.cookie)).statusCode).toBe(404)
  const raw=JSON.stringify({...body,targets:[],padding:''}),exact=raw.replace('"padding":""','"padding":"'+'x'.repeat(131072-Buffer.byteLength(raw))+'"')
  for(const [payload,status] of [[exact,400],[exact+' ',413]] as const){const r=await f.entries.teacher.inject({method:'POST',url:path,payload,headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','content-type':'application/json',cookie:f.owner.cookie}});expect(r.statusCode).toBe(status)}
  const [before]=await f.db.execute([{sql:'SELECT SUM(revision) AS n FROM judgment WHERE activity_id=?',params:[f.id],mode:'get'}]);expect(before).toEqual({n:0})
  const valid=JSON.stringify(body),validAtLimit=valid+' '.repeat(131072-Buffer.byteLength(valid))
  const accepted=await f.entries.teacher.inject({method:'POST',url:path,payload:validAtLimit,headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','content-type':'application/json',cookie:f.owner.cookie}})
  expect(accepted.statusCode).toBe(200);expect(accepted.json()).toMatchObject({targetCount:1000,resultRevision:1})
  expect((await f.req(path,body,f.owner.cookie)).json()).toEqual(accepted.json())
  const [count]=await f.db.execute([{sql:'SELECT SUM(revision) AS n FROM judgment WHERE activity_id=?',params:[f.id],mode:'get'}]);expect(count).toEqual({n:1000})
 }finally{await f.close()}
},60000)

test('prepare rejects batch before mutation with a clear phase error',async()=>{
 const f=await classroomHttp();try{const r=await f.req(`/teacher/activities/${f.id}/grading-batches`,{questionNo:'1',status:'correct',targets:[{groupId:'A',expectedJudgmentRevision:0}],requestId:randomUUID()},f.owner.cookie);expect(r.statusCode).toBe(409);expect(r.json().code).toBe('WRONG_PHASE')}finally{await f.close()}
})
