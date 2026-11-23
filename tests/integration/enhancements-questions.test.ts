import {test,expect} from 'vitest'
import {randomUUID,createHash} from 'node:crypto'
import {enhancementFixture} from '../fixtures/enhancements/scenarios'
import {applyMigrations} from '../../apps/server/src/db/migrations'
import {teachingOperation} from '../../apps/server/src/activity/teaching-engine'
import {classroomHttp} from '../fixtures/enhancements/http'

test('20-child and 500-question boundaries reject overflow atomically; imported coordinates remain intact',()=>{
  const f=enhancementFixture(),db=f.db;applyMigrations(db)
  try{
    db.prepare("INSERT INTO activity_rules(activity_id) VALUES ('fixture')").run()
    const token=createHash('sha256').update('question-owner').digest('hex');db.prepare("INSERT INTO session(token_hash,role,teacher_id,expires_at) VALUES (?,'teacher','owner',?)").run(token,4_000_000_000_000)
    const actor={teacher_id:'owner',token_hash:token},command=(i:number)=>({id:'fixture',actor,questionNo:`1（${i}）`,unitId:'1',ordinal:i-1,kind:'short',content:'題文',requestId:randomUUID(),expectedRevision:i-1})
    for(let i=1;i<=20;i++)teachingOperation(db,'question-create',command(i))
    expect(()=>teachingOperation(db,'question-create',command(21))).toThrow('UNIT_LIMIT')
    expect(db.prepare("SELECT 1 FROM question WHERE question_no='1（21）'").get()).toBeUndefined()
    expect(db.prepare("SELECT sheet_id,target_row,target_col FROM question WHERE question_no='1（1）'").get()).toEqual({sheet_id:0,target_row:1,target_col:1})
    for(let i=2;i<=481;i++)db.prepare("INSERT INTO question VALUES ('fixture',?,?,NULL,NULL,NULL,NULL,NULL)").run(String(i),String(i))
    expect(db.prepare('SELECT COUNT(*) AS n FROM question').get()).toEqual({n:500})
    expect(()=>teachingOperation(db,'question-create',{...command(21),questionNo:'999',unitId:'999',ordinal:500,expectedRevision:20})).toThrow('QUESTION_LIMIT')
    expect(db.pragma('foreign_key_check')).toEqual([])
  }finally{f.close()}
})
test('question API uses twenty per page, maximum fifty and rejects malformed or another scope cursor',async()=>{
  const f=await classroomHttp()
  try{
    for(let i=1;i<=21;i++)expect((await f.addQuestion({questionNo:String(i),unitId:String(i),ordinal:i-1,content:'題文',kind:'short'})).statusCode).toBe(201)
    const base=`/teacher/activities/${f.id}/questions`,first=await f.req(base,undefined,f.owner.cookie)
    expect(first.json().items).toHaveLength(20)
    const second=await f.req(base+'?cursor='+encodeURIComponent(first.json().nextCursor),undefined,f.owner.cookie)
    expect(second.json().items).toHaveLength(1);expect(second.json().items[0].questionNo).toBe('21')
    for(const suffix of ['?limit=0','?limit=51','?limit=1.5','?cursor=broken'])expect((await f.req(base+suffix,undefined,f.owner.cookie)).statusCode).toBe(400)
    const created=await f.req('/teacher/activities',{name:'other',rulesVersion:'classroom-v1',requestId:randomUUID()},f.owner.cookie)
    expect((await f.req(`/teacher/activities/${created.json().activityId}/questions?cursor=${encodeURIComponent(first.json().nextCursor)}`,undefined,f.owner.cookie)).statusCode).toBe(400)
  }finally{await f.close()}
},15000)
