import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {gradingHttp} from '../fixtures/enhancements/grading'
import {closedClassroom} from '../fixtures/enhancements/closed'
import {teachingOperation} from '../../apps/server/src/activity/teaching-engine'

test('grading history paginates 20/50 with scoped cursors and supports versioned HTTP undo',async()=>{
 const f=await gradingHttp()
 try{
  const first=await f.batch([0],'correct',0)
  for(let i=0;i<20;i++)expect((await f.batch([0],'correct',1)).statusCode).toBe(200)
  const path=f.base+'/grading-batches',page=(await f.req(path,undefined,f.owner.cookie)).json()
  expect(page.items).toHaveLength(20);expect(page.nextCursor).toBeTruthy()
  expect((await f.req(path+'?limit=50',undefined,f.owner.cookie)).json().items).toHaveLength(21)
  expect((await f.req(path+'?cursor='+encodeURIComponent(page.nextCursor),undefined,f.owner.cookie)).json().items).toHaveLength(1)
  for(const q of ['limit=0','limit=51','limit=1.5','cursor=garbage'])expect((await f.req(path+'?'+q,undefined,f.owner.cookie)).statusCode).toBe(400)
  const qCursor=(await f.req(f.base+'/questions?limit=1',undefined,f.owner.cookie)).json().nextCursor
  expect((await f.req(path+'?cursor='+encodeURIComponent(qCursor),undefined,f.owner.cookie)).statusCode).toBe(400)
  expect((await f.req(path,undefined,f.other.cookie)).statusCode).toBe(404)
  const undone=await f.req(path+'/'+first.json().batchId+'/undo',{expectedBatchRevision:0,requestId:randomUUID()},f.owner.cookie)
  expect(undone.statusCode).toBe(200);expect(undone.json().batchRevision).toBe(1)
 }finally{await f.close()}
},15000)

test('formal lock blocks local grading; display unknown allows grading and updates desired selection in the same transaction',()=>{
 const f=closedClassroom(true),db=f.db
 try{
  const op=randomUUID(),input={id:'fixture',actor:f.actor,questionNo:'1（1）',status:'incorrect',targets:[{groupId:'A',expectedJudgmentRevision:0}],requestId:randomUUID()}
  db.prepare("INSERT INTO verified_export(operation_id,activity_id,fence,result_revision,target_digest,lease_expires_at,request_id,request_digest,created_at,status,purpose) VALUES (?,'fixture',1,0,?,1,?,?,1,'unknown','formal')").run(op,'d'.repeat(64),randomUUID(),'e'.repeat(64))
  db.prepare("UPDATE activity SET export_lock=? WHERE id='fixture'").run(op)
  expect(()=>teachingOperation(db,'grading-batch',input)).toThrow('EXPORT_IN_PROGRESS')
  db.prepare("UPDATE verified_export SET purpose='display' WHERE operation_id=?").run(op)
  teachingOperation(db,'grading-batch',input)
  expect(db.prepare("SELECT source_group_id,state FROM display_selection WHERE question_no='1（1）'").get()).toEqual({source_group_id:'B',state:'blocked-unknown'})
  expect(db.prepare("SELECT status FROM verified_export WHERE operation_id=?").get(op)).toEqual({status:'unknown'})
 }finally{f.close()}
})
