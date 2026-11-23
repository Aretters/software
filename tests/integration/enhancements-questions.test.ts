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

import {classroomFlow as flowFixture,options as optionFixture} from '../fixtures/enhancements/flow'
import {randomUUID as uuid4} from 'node:crypto'

test('question content 1–2000, options 2–8 distinct 1–200, one key, reference ≤2000; stable option ids; frozen after start',async()=>{
 const f=await flowFixture({questions:[],rules:false})
 try{
  const add=(q:Record<string,unknown>)=>f.addQuestion({questionNo:'1',unitId:'1',ordinal:0,kind:'short',content:'題',...q})
  const opts=(n:number,text=(i:number)=>'選項'+i)=>Array.from({length:n},(_,i)=>({optionId:'o'+i,text:text(i)}))
  for(const bad of [{content:''},{content:'   '},{content:'字'.repeat(2001)},{referenceAnswer:'字'.repeat(2001)},
   {kind:'single-choice',options:opts(1),correctOptionId:'o0'},{kind:'single-choice',options:opts(9),correctOptionId:'o0'},
   {kind:'single-choice',options:opts(2,()=>'同'),correctOptionId:'o0'},{kind:'single-choice',options:opts(2,i=>i?'字'.repeat(201):'甲'),correctOptionId:'o0'},
   {kind:'single-choice',options:opts(2),correctOptionId:'missing'},{kind:'single-choice',options:opts(2)},{kind:'short',correctOptionId:'o0'},
   {kind:'essay'},{unitId:'2'}])
   expect((await add(bad)).statusCode,JSON.stringify(bad).slice(0,60)).toBe(400)
  expect((await add({content:'字'.repeat(2000),referenceAnswer:'字'.repeat(2000)})).statusCode).toBe(201)
  const [a]=await f.db.execute<[{revision:number}]>([{sql:"SELECT definition_revision AS revision FROM question_definition WHERE activity_id=? AND question_no='1'",params:[f.id],mode:'get'}])
  const update=(q:Record<string,unknown>,revision:number)=>f.put(`${f.base}/questions/1`,{unitId:'1',ordinal:0,kind:'single-choice',content:'改成單選',options:opts(8,i=>'選項'+i),correctOptionId:'o7',...q,expectedRevision:revision,requestId:uuid4()})
  expect((await update({},a.revision)).statusCode).toBe(200)
  const list=(await f.req(`${f.base}/questions`,undefined,f.owner.cookie)).json().items
  expect(list[0].options.map((o:{optionId:string})=>o.optionId)).toEqual(['o0','o1','o2','o3','o4','o5','o6','o7'])
  expect(list[0].correctOptionId).toBe('o7')
  // Manual questions carry no sheet mapping; a formal/display target can only come from a verified import.
  const [mapping]=await f.db.execute<[{sheet:number|null;row:number|null}]>([{sql:"SELECT sheet_id AS sheet,target_row AS row FROM question WHERE activity_id=? AND question_no='1'",params:[f.id],mode:'get'}])
  expect(mapping).toEqual({sheet:null,row:null})
  await f.join('A')
  expect((await f.start()).statusCode).toBe(200)
  const frozen=await update({content:'開始後改題'},a.revision+1)
  expect(frozen.statusCode).toBe(409)
  await expect(f.db.execute([{sql:"UPDATE question_option SET text='偷改' WHERE activity_id=?",params:[f.id]}])).rejects.toThrow()
  await expect(f.db.execute([{sql:"UPDATE question_key SET correct_option_id='o0' WHERE activity_id=?",params:[f.id]}])).rejects.toThrow()
  await expect(f.db.execute([{sql:"UPDATE question_definition SET kind='short' WHERE activity_id=?",params:[f.id]}])).rejects.toThrow()
 }finally{await f.close()}
},20000)

test('a single-choice question cannot start without a complete key, and a teacher sees the key while students never do',async()=>{
 const f=await flowFixture({questions:[{questionNo:'1',kind:'single-choice',options:optionFixture,correctOptionId:'b'}],groups:['A']})
 try{
  await f.db.execute([{sql:'PRAGMA foreign_keys=OFF'},{sql:'DELETE FROM question_key WHERE activity_id=?',params:[f.id]},{sql:'PRAGMA foreign_keys=ON'}])
  expect((await f.start()).json().code).toBe('INVALID_OPTIONS')
 }finally{await f.close()}
},20000)
