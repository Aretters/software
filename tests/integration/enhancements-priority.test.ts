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

import {classroomFlow,short} from '../fixtures/enhancements/flow'
import {randomUUID as uuid4} from 'node:crypto'

test('lowest current total among −2/0/5 alone gets priority; pending answers count as zero; late groups never gain the open unit',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'},{questionNo:'2'},{questionNo:'3'}],groups:['A','B','C']})
 try{
  await f.start();await f.openUnit('1')
  // First unit: everyone is tied at zero, so all share the same three seconds.
  expect(await f.eligible('1')).toEqual(['A','B','C'])
  await f.submit('C','1',[short('1','對',1)]);await f.submit('A','1',[short('1','錯',2)]);await f.submit('B','1',[short('1','未判',3)])
  await f.closeUnit('1')
  await f.judge('C','1','correct');await f.judge('A','1','incorrect')
  // B is still pending: its wager is not counted yet.
  expect(await f.totals()).toEqual({A:-2,B:0,C:5})
  await f.openUnit('2')
  expect(await f.eligible('2')).toEqual(['A'])
  // B is not eligible during the window; a group joining now also has no eligibility for this unit.
  expect((await f.submit('B','2',[short('2','早到')])).json().code).toBe('PRIORITY_WAIT')
  expect((await f.join('D')).statusCode).toBe(201)
  expect((await f.submit('D','2',[short('2','晚加入')])).json().code).toBe('PRIORITY_WAIT')
  // Changing scores after the unit opened does not change its frozen eligibility.
  await f.judge('B','1','incorrect')
  expect(await f.eligible('2')).toEqual(['A'])
  const [snapshot]=await f.db.execute<[{lowest:number}]>([{sql:'SELECT lowest_total AS lowest FROM unit_priority_snapshot WHERE activity_id=? AND unit_id=?',params:[f.id,'2'],mode:'get'}])
  expect(snapshot.lowest).toBe(-2)
  // After the window everybody may answer, including the late group.
  await f.setTime('UPDATE question_unit SET priority_until=0 WHERE activity_id=? AND id=?',[f.id,'2'])
  expect((await f.submit('D','2',[short('2','晚加入')])).statusCode).toBe(200)
  await f.closeUnit('2')
  // Next unit compares fresh totals: B is now −3, the unique lowest; the new group D starts at 0.
  await f.openUnit('3')
  expect(await f.totals()).toMatchObject({B:-3,D:0})
  expect(await f.eligible('3')).toEqual(['B'])
 }finally{await f.close()}
},20000)

test('negative ties share priority and the frozen snapshot rows cannot be edited',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A','B','C']})
 try{
  await f.start();await f.openUnit('1')
  for(const g of ['A','B'])await f.submit(g,'1',[short('1','錯',2)])
  await f.closeUnit('1');await f.judge('A','1','incorrect');await f.judge('B','1','incorrect')
  await f.openUnit('2')
  expect(await f.eligible('2')).toEqual(['A','B'])
  await expect(f.db.execute([{sql:'DELETE FROM unit_priority_group WHERE activity_id=?',params:[f.id]}])).rejects.toThrow()
 }finally{await f.close()}
},20000)

test('previous-final requires an owned, finished source without pending answers and a one-to-one confirmed mapping; unmapped groups get none',async()=>{
 const previous=await classroomFlow({questions:[{questionNo:'1'}],groups:['甲','乙','丙']})
 try{
  // Build a finished source: 甲 −1, 乙 5, 丙 0.
  await previous.start();await previous.openUnit('1')
  await previous.submit('乙','1',[short('1','對',1)]);await previous.submit('甲','1',[short('1','錯',1)])
  await previous.closeUnit('1');await previous.judge('乙','1','correct');await previous.judge('甲','1','incorrect');await previous.end()
  const source=await previous.teacherView()
  const next=(await previous.req('/teacher/activities',{name:'下一場',requestId:uuid4(),rulesVersion:'classroom-v1'},previous.owner.cookie)).json()
  const base=`/teacher/activities/${next.activityId}`
  await previous.req(base+'/questions',{questionNo:'1',unitId:'1',ordinal:0,content:'題',kind:'short',expectedRevision:0,requestId:uuid4()},previous.owner.cookie)
  const join=async(name:string)=>(await previous.req('/student/activities/join',{activityCode:next.activityCode,groupName:name,groupPassword:'group-test-password',confirmCreate:true},undefined,'student')).json().groupId as string
  const X=await join('X'),Y=await join('Y'),Z=await join('Z')
  const sourceGroup=(name:string)=>source.groups.find((g:{name:string})=>g.name===name).id
  const rules=(mappings:{groupId:string;sourceGroupId:string}[],revision=0,extra:Record<string,unknown>={})=>previous.put(base+'/rules',{openingMode:'all',priorityPolicy:'previous-final',previousActivityId:previous.id,previousResultRevision:source.resultRevision,groupMappings:mappings,publicScoresEnabled:false,liveSheetEnabled:false,expectedRevision:revision,requestId:uuid4(),...extra})
  expect((await rules([{groupId:X,sourceGroupId:sourceGroup('甲')},{groupId:Y,sourceGroupId:sourceGroup('甲')}])).json().code).toBe('INVALID_PRIORITY')
  expect((await rules([{groupId:X,sourceGroupId:sourceGroup('甲')}],0,{previousResultRevision:source.resultRevision+1})).json().code).toBe('VERSION_CONFLICT')
  expect((await rules([])).json().code).toBe('INVALID_PRIORITY')
  // Another teacher cannot use these results as a priority source.
  const foreign=(await previous.req('/teacher/activities',{name:'他人',requestId:uuid4(),rulesVersion:'classroom-v1'},previous.other.cookie)).json()
  expect((await previous.put(`/teacher/activities/${foreign.activityId}/rules`,{openingMode:'all',priorityPolicy:'previous-final',previousActivityId:previous.id,previousResultRevision:source.resultRevision,groupMappings:[],publicScoresEnabled:false,liveSheetEnabled:false,expectedRevision:0,requestId:uuid4()},previous.other.cookie)).json().code).toBe('INVALID_PRIORITY')
  // 甲 (−1) is lowest; Z stays unmapped and therefore has no priority.
  expect((await rules([{groupId:X,sourceGroupId:sourceGroup('甲')},{groupId:Y,sourceGroupId:sourceGroup('乙')}])).statusCode).toBe(200)
  expect((await previous.req(base+'/start',{},previous.owner.cookie)).statusCode).toBe(200)
  const [rows]=await previous.db.execute<[{g:string}[]]>([{sql:'SELECT group_id AS g FROM unit_priority_group WHERE activity_id=?',params:[next.activityId],mode:'all'}])
  expect(rows.map(r=>r.g)).toEqual([X])
  expect(Z).toBeTruthy()
 }finally{await previous.close()}
},20000)
