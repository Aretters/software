import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomHttp,responseCookie} from '../fixtures/enhancements/http'
import {groupPasswordValid} from '../../apps/server/src/teaching/group-credentials'

test('group passwords validate exact code points and never trim the supplied secret',()=>{
  expect(groupPasswordValid('字'.repeat(6))).toBe(true);expect(groupPasswordValid('字'.repeat(64))).toBe(true)
  for(const value of ['x'.repeat(5),'字'.repeat(65),' '.repeat(6),'abc\ndef',null])expect(groupPasswordValid(value)).toBe(false)
})

test('concurrent first creation cannot overwrite a group; password reset revokes sessions but retains history',async()=>{
  const f=await classroomHttp()
  try{
    expect((await f.join('A','group-password',false)).statusCode).toBe(409)
    const parallel=await Promise.all([f.join('A','  test-password  '),f.join('A','other-password')])
    const success=parallel.find(r=>r.statusCode===201)!
    expect(parallel.map(r=>r.statusCode).sort()).toEqual([201,409])
    const correct=parallel[0].statusCode===201?'  test-password  ':'other-password',wrong=correct==='other-password'?'  test-password  ':'test-password'
    expect((await f.join('A',wrong)).statusCode).toBe(403)
    const second=await f.join(' A ',correct)
    expect(second.statusCode).toBe(201);expect(second.json().groupId).toBe(success.json().groupId)
    const id=success.json().groupId,cookie=responseCookie(success)
    expect((await f.join('A',correct,false)).statusCode).toBe(201)
    await f.db.execute([{sql:"INSERT INTO google_identity VALUES ('identity','google','fixture-sub',NULL,1)"},{sql:'INSERT INTO identity_membership VALUES (?,?,?,?,1,1,NULL)',params:[randomUUID(),'identity',f.id,id]}],true)
    const payload={newPassword:'reset-password',expectedCredentialRevision:1,requestId:randomUUID()},path=`/teacher/activities/${f.id}/groups/${id}/password-reset`
    expect((await f.req(path,{...payload,expectedCredentialRevision:2},f.owner.cookie)).statusCode).toBe(409)
    expect((await f.req(path,payload,f.other.cookie)).statusCode).toBe(404)
    expect((await f.req(`/student/activities/${f.id}/view`,undefined,cookie,'student')).statusCode).toBe(200)
    const reset=await f.req(path,payload,f.owner.cookie)
    expect(reset.statusCode).toBe(200);expect(reset.json().credentialRevision).toBe(2)
    expect((await f.req(path,payload,f.owner.cookie)).statusCode).toBe(200)
    expect((await f.req(`/student/activities/${f.id}/view`,undefined,cookie,'student')).statusCode).toBe(401)
    const [sessions,history,receipt]=await f.db.execute([{sql:"SELECT COUNT(*) AS n FROM session WHERE activity_id=? AND role='student'",params:[f.id],mode:'get'},{sql:'SELECT COUNT(*) AS n FROM identity_membership WHERE activity_id=?',params:[f.id],mode:'get'},{sql:'SELECT digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?',params:[f.id,payload.requestId],mode:'get'}])
    expect(sessions).toEqual({n:0});expect(history).toEqual({n:1});expect(JSON.stringify(receipt)).not.toContain('reset-password')
    const [guards]=await f.db.execute([{sql:'SELECT COUNT(*) AS n FROM student_session_guard',mode:'get'}]);expect(guards).toEqual({n:0})
    expect((await f.join('A','reset-password')).statusCode).toBe(201)
  }finally{await f.close()}
},15000)
