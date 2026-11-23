import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {createHash} from 'node:crypto'
import {closedClassroom} from '../fixtures/enhancements/closed'
import {teachingOperation} from '../../apps/server/src/activity/teaching-engine'

test('grading batch is atomic, canonical and undo restores all components without decreasing judgment revisions',()=>{
  const f=closedClassroom()
  try{
    const input={id:'fixture',questionNo:'1（1）',status:'correct',targets:['A','B','C','D','E'].map(groupId=>({groupId,expectedJudgmentRevision:0})),requestId:randomUUID(),actor:f.actor}
    const first=teachingOperation(f.db,'grading-batch',input) as {batchId:string;resultRevision:number}
    expect(first.resultRevision).toBe(1)
    expect(teachingOperation(f.db,'grading-batch',{...input,targets:[...input.targets].reverse()})).toEqual(first)
    const restored=teachingOperation(f.db,'grading-undo',{id:'fixture',batchId:first.batchId,expectedBatchRevision:0,requestId:randomUUID(),actor:f.actor}) as {resultRevision:number}
    expect(restored.resultRevision).toBe(2)
    expect(f.db.prepare('SELECT revision FROM judgment').all()).toEqual(Array.from({length:5},()=>({revision:2})))
    expect(f.db.prepare('SELECT SUM(wager_score+speed_score) AS total FROM score_component_state').get()).toEqual({total:0})
    expect(f.db.prepare("SELECT SUM(delta) AS total FROM score_component_entry").get()).toEqual({total:0})
    expect(()=>teachingOperation(f.db,'grading-undo',{id:'fixture',batchId:first.batchId,expectedBatchRevision:0,requestId:randomUUID(),actor:f.actor})).toThrow('VERSION_CONFLICT')
  }finally{f.close()}
})

test('batch refuses wrong question/owner and changed intent, while undo replay is idempotent and never exposes redo',()=>{
 const f=closedClassroom(),db=f.db
 try{
  const input={id:'fixture',questionNo:'1（1）',status:'correct',targets:[{groupId:'A',expectedJudgmentRevision:0}],requestId:randomUUID(),actor:f.actor}
  expect(()=>teachingOperation(db,'grading-batch',{...input,questionNo:'99'})).toThrow('NOT_FOUND')
  const token=createHash('sha256').update('other-batch-owner').digest('hex')
  db.prepare("INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',4000000000000,'other-owner')").run(token)
  expect(()=>teachingOperation(db,'grading-batch',{...input,actor:{teacher_id:'other-owner',token_hash:token}})).toThrow('NOT_FOUND')
  const first=teachingOperation(db,'grading-batch',input) as {batchId:string}
  expect(()=>teachingOperation(db,'grading-batch',{...input,status:'incorrect'})).toThrow('REQUEST_CONFLICT')
  const undo={id:'fixture',actor:f.actor,batchId:first.batchId,expectedBatchRevision:0,requestId:randomUUID()}
  const result=teachingOperation(db,'grading-undo',undo)
  expect(teachingOperation(db,'grading-undo',undo)).toEqual(result)
  expect(()=>teachingOperation(db,'grading-undo',{...undo,requestId:randomUUID(),expectedBatchRevision:1})).toThrow('VERSION_CONFLICT')
  expect(db.prepare("SELECT revision FROM judgment WHERE group_id='A'").get()).toEqual({revision:2})
 }finally{f.close()}
})

test('one stale target, duplicate/oversized targets and ABA undo fail without any partial changes',()=>{
  const f=closedClassroom()
  try{
    const input={id:'fixture',questionNo:'1（1）',status:'correct',requestId:randomUUID(),actor:f.actor}
    for(const targets of [[],[{groupId:'A',expectedJudgmentRevision:0},{groupId:'B',expectedJudgmentRevision:9}],[{groupId:'A',expectedJudgmentRevision:0},{groupId:'A',expectedJudgmentRevision:0}],Array.from({length:201},(_,i)=>({groupId:String(i),expectedJudgmentRevision:0}))]){
      expect(()=>teachingOperation(f.db,'grading-batch',{...input,targets})).toThrow()
      expect(f.db.prepare('SELECT SUM(revision) AS total FROM judgment').get()).toEqual({total:0})
    }
    const batch=teachingOperation(f.db,'grading-batch',{...input,targets:[{groupId:'A',expectedJudgmentRevision:0}]}) as {batchId:string}
    for(const [revision,status] of [[1,'incorrect'],[2,'correct']] as const)teachingOperation(f.db,'judge',{...input,group:'A',expectedRevision:revision,status,requestId:randomUUID()})
    const before=f.db.prepare('SELECT * FROM score_component_state').all()
    expect(()=>teachingOperation(f.db,'grading-undo',{id:'fixture',batchId:batch.batchId,expectedBatchRevision:0,requestId:randomUUID(),actor:f.actor})).toThrow('VERSION_CONFLICT')
    expect(f.db.prepare('SELECT * FROM score_component_state').all()).toEqual(before)
  }finally{f.close()}
})
