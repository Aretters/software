import {seedHistoricalActivity} from '../fixtures/activity-history'
import { expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import { testApp } from '../fixtures/teacher-onboarding/app'

test('006 creation is explicit and idempotent; old activities stay outside new policy', async () => {
  const f = testApp()
  try {
    const owner = await f.account()
    const body = { name: '新教室', requestId: randomUUID(), profile: 'extended', rulesVersion: 'classroom-v1' }
    const first = await f.req('/teacher/activities', body, owner.cookie)
    expect(first.statusCode).toBe(201)
    expect(first.json().rulesVersion).toBe('classroom-v1')
    const id = first.json().activityId
    const replay = await f.req('/teacher/activities', body, owner.cookie)
    expect(replay.statusCode).toBe(200)
    expect(replay.json().activityId).toBe(id)
    expect((await f.req('/teacher/activities', { ...body, name: '不同意圖' }, owner.cookie)).statusCode).toBe(409)
    const old = {json:()=>historical}; const historical=await seedHistoricalActivity(f.db,owner.cookie,{name:'舊規則',requestId:randomUUID()})
    const [rules] = await f.db.execute([{ sql: 'SELECT activity_id FROM activity_rules', mode: 'all' }])
    expect(rules).toEqual([{ activity_id: id }])
    expect(old.json().rulesVersion).toBeUndefined()
    // A partially implemented classroom cannot silently fall back to passwordless legacy joining.
    expect((await f.req('/student/activities/join', { activityCode: first.json().activityCode, groupName: 'A' }, undefined, 'student')).statusCode).not.toBe(201)
  } finally { await f.close() }
})

test('006 creation rejects unknown versions, base profile, extra fields and unauthenticated callers', async () => {
  const f = testApp()
  try {
    const owner = await f.account()
    const body = { name: '新教室', requestId: randomUUID(), rulesVersion: 'classroom-v1' }
    for (const bad of [{ ...body, rulesVersion: 'other' }, { ...body, profile: 'base' }, { ...body, unknown: true }]) {
      expect((await f.req('/teacher/activities', bad, owner.cookie)).statusCode).toBe(400)
    }
    expect((await f.req('/teacher/activities', body)).statusCode).toBe(401)
  } finally { await f.close() }
})

import {classroomFlow as dispatchFlow,short as dShort} from '../fixtures/enhancements/flow'
import {randomUUID as dId} from 'node:crypto'

test('base and 004 extended activities never touch the new ledger, priority snapshots or group passwords; 006 rules cannot be bypassed in the DB after start',async()=>{
 const f=await dispatchFlow({questions:[{questionNo:'1'}],groups:['A']})
 try{
  for(const profile of ['base','extended'] as const){
   const legacy=await seedHistoricalActivity(f.db,f.owner.cookie,{name:profile,requestId:dId(),profile}),id=legacy.activityId
   await f.db.execute([{sql:"INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL)",params:[id]}])
   const joined=await f.req('/student/activities/join',{activityCode:legacy.activityCode,groupName:'甲'},undefined,'student')
   expect(joined.statusCode).toBe(201)
   await f.req(`/teacher/activities/${id}/start`,{},f.owner.cookie)
   const view=(await f.req(`/teacher/activities/${id}/view`,undefined,f.owner.cookie)).json()
   expect(view.rulesVersion).toBeUndefined()
   const [rows]=await f.db.execute<[{c:number;g:number;s:number;p:number;e:number}]>([{sql:`SELECT (SELECT COUNT(*) FROM group_credential WHERE activity_id=?) AS c,(SELECT COUNT(*) FROM student_session_guard g JOIN session s ON s.token_hash=g.token_hash WHERE s.activity_id=?) AS g,
    (SELECT COUNT(*) FROM score_component_state WHERE activity_id=?) AS s,(SELECT COUNT(*) FROM unit_priority_snapshot WHERE activity_id=?) AS p,(SELECT COUNT(*) FROM activity_rules WHERE activity_id=?) AS e`,params:[id,id,id,id,id],mode:'get'}])
   expect(rows).toEqual({c:0,g:0,s:0,p:0,e:0})
   // A 006 rules row can never be attached after the fact.
   await expect(f.db.execute([{sql:'INSERT INTO activity_rules(activity_id) VALUES (?)',params:[id]}])).rejects.toThrow()
  }
  await f.start()
  for(const sql of ['DELETE FROM activity_rules WHERE activity_id=?',"UPDATE activity SET mode='first-come' WHERE id=?","UPDATE activity SET bonus_profile='base' WHERE id=?","UPDATE activity_rules SET opening_mode='all',priority_policy='none' WHERE activity_id=?",'UPDATE activity_rules SET live_sheet_enabled=1 WHERE activity_id=?'])
   await expect(f.db.execute([{sql,params:[f.id]}]),sql).rejects.toThrow()
  // The 006 activity still dispatches to its own policy after those refused attempts.
  await f.openUnit('1')
  expect((await f.submit('A','1',[dShort('1','答',1)])).statusCode).toBe(200)
  const [own]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM score_component_state WHERE activity_id=?',params:[f.id],mode:'get'}])
  expect(own.n).toBe(1)
 }finally{await f.close()}
},20000)
