import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {createHash} from 'node:crypto'
import {enhancementFixture} from '../fixtures/enhancements/scenarios'
import {applyMigrations} from '../../apps/server/src/db/migrations'
import {teachingOperation} from '../../apps/server/src/activity/teaching-engine'

function prepared(all=false){
  const f=enhancementFixture(),db=f.db;applyMigrations(db)
  db.prepare('INSERT INTO activity_rules(activity_id,opening_mode,priority_policy) VALUES (?,?,?)').run('fixture',all?'all':'sequential',all?'none':'lowest-current')
  const token=createHash('sha256').update('lifecycle-teacher').digest('hex');db.prepare("INSERT INTO session(token_hash,role,teacher_id,expires_at) VALUES (?,'teacher','owner',?)").run(token,4_000_000_000_000)
  const actor={teacher_id:'owner',token_hash:token}
  for(const [i,q] of ['1（1）','1（2）','2'].entries())teachingOperation(db,'question-create',{id:'fixture',actor,questionNo:q,unitId:q[0],ordinal:i,content:'題目',kind:'short',expectedRevision:i,requestId:randomUUID()})
  return {...f,actor}
}

test('sequential opening freezes all tied lowest groups; late groups have no current eligibility and three seconds ends exactly',()=>{
  const f=prepared()
  try{
    teachingOperation(f.db,'start',{id:'fixture',actor:f.actor,time:1000})
    teachingOperation(f.db,'unit-open',{id:'fixture',actor:f.actor,unitId:'1',expectedRevision:0,requestId:randomUUID(),time:2000})
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM unit_priority_group').get()).toEqual({n:5})
    f.db.prepare("INSERT INTO activity_group VALUES ('fixture','late','late','late')").run()
    expect(f.db.prepare("SELECT 1 FROM unit_priority_group WHERE group_id='late'").get()).toBeUndefined()
    const token=createHash('sha256').update('late').digest('hex')
    f.db.prepare("INSERT INTO group_credential VALUES ('fixture','late','fixture-hash',1,1,1,NULL)").run()
    f.db.prepare("INSERT INTO session(token_hash,role,expires_at,activity_id,group_id) VALUES (?,'student',?,'fixture','late')").run(token,4_000_000_000_000)
    f.db.prepare('INSERT INTO student_session_guard VALUES (?,1,?)').run(token,'generation')
    const input={id:'fixture',group:'late',studentActor:token,unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（1）',answerText:'甲',wager:0},{questionNo:'1（2）',answerText:'乙',wager:0}]}
    expect(()=>teachingOperation(f.db,'batch-submit',{...input,time:4999})).toThrow('PRIORITY_WAIT')
    expect(teachingOperation(f.db,'batch-submit',{...input,time:5000})).toMatchObject({accepted:true})
    teachingOperation(f.db,'unit-close',{id:'fixture',actor:f.actor,unitId:'1',expectedRevision:1,requestId:randomUUID(),time:6000})
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM unit_priority_group').get()).toEqual({n:5})
  }finally{f.close()}
})

test('all-mode none opens every unit immediately and one expiry closes all open units exactly once',()=>{
  const f=prepared(true)
  try{
    f.db.prepare("UPDATE activity SET duration_seconds=1 WHERE id='fixture'").run()
    expect(teachingOperation(f.db,'start',{id:'fixture',actor:f.actor,time:1000})).toBe(true)
    expect(f.db.prepare("SELECT COUNT(*) AS n FROM question_unit WHERE status='open'").get()).toEqual({n:2})
    expect(f.db.prepare('SELECT priority_until FROM question_unit').all()).toEqual([{priority_until:1000},{priority_until:1000}])
    expect(teachingOperation(f.db,'expire',{id:'fixture',time:1999})).toBe(false)
    expect(teachingOperation(f.db,'expire',{id:'fixture',time:2000})).toBe(true)
    expect(teachingOperation(f.db,'expire',{id:'fixture',time:2001})).toBe(false)
    expect(f.db.prepare("SELECT COUNT(*) AS n FROM question_unit WHERE status='closed'").get()).toEqual({n:2})
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM published_unit_state').get()).toEqual({n:2})
  }finally{f.close()}
})
