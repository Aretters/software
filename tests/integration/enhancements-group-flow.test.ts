import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'

test('first creator → same-group member → new group after start → next unit lowest → reset and reconnect',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A','B']})
 try{
  // Same group, second device: must use the creator's password; a wrong one creates nothing.
  expect((await f.join('A','wrong-password')).json().code).toBe('GROUP_PASSWORD_INCORRECT')
  const member=await f.join('A')
  expect(member.json().groupId).toBe(f.groups.get('A')!.id)
  await f.start();await f.openUnit('1')
  await f.submit('A','1',[short('1','甲',3)]);await f.submit('B','1',[short('1','乙',1)])
  await f.closeUnit('1');await f.judge('A','1','correct');await f.judge('B','1','correct')
  // A new group joins mid-activity and starts at zero, which now makes it the lowest for the next unit.
  expect((await f.join('C')).statusCode).toBe(201)
  expect(await f.totals()).toEqual({A:7,B:3,C:0})
  expect(await f.eligible('1')).not.toContain('C')
  await f.openUnit('2')
  expect(await f.eligible('2')).toEqual(['C'])
  // Teacher resets A's password: every old A session is revoked (guard rows cascade away), history rows stay.
  const view=await f.teacherView(),groupA=view.groups.find((g:{name:string})=>g.name==='A')
  const guards=async()=>(await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM student_session_guard g JOIN session s ON s.token_hash=g.token_hash WHERE s.activity_id=? AND s.group_id=?',params:[f.id,groupA.id],mode:'get'}]))[0].n
  expect(await guards()).toBe(2)
  expect((await f.req(`${f.base}/groups/${groupA.id}/password-reset`,{newPassword:'new-group-pass',requestId:randomUUID(),expectedCredentialRevision:groupA.credentialRevision},f.owner.cookie)).statusCode).toBe(200)
  expect(await guards()).toBe(0)
  expect((await f.req(`/student/activities/${f.id}/view`,undefined,f.groups.get('A')!.cookie,'student')).statusCode).toBe(401)
  // Reconnect with the new password: same group, same submissions, same score.
  const back=await f.join('A','new-group-pass')
  expect(back.json().groupId).toBe(groupA.id)
  const restored=(await f.req(`/student/activities/${f.id}/view`,undefined,f.responseCookie(back),'student')).json()
  expect(restored.totalScore).toBe(7);expect(restored.submissions.map((s:{questionNo:string})=>s.questionNo)).toEqual(['1'])
  const [kept]=await f.db.execute<[{n:number}]>([{sql:'SELECT COUNT(*) AS n FROM submission WHERE activity_id=? AND group_id=?',params:[f.id,groupA.id],mode:'get'}])
  expect(kept.n).toBe(1)
  // The old password is gone for everyone.
  expect((await f.join('A')).json().code).toBe('GROUP_PASSWORD_INCORRECT')
 }finally{await f.close()}
},20000)
