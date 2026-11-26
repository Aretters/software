import {seedHistoricalActivity} from '../fixtures/activity-history'
import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short,choice,options} from '../fixtures/enhancements/flow'

test('public leaderboard: members only, allowlisted fields, ties ranked 1/1/3, provisional flag, nothing from open units',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'},{questionNo:'2',kind:'single-choice',options,correctOptionId:'a'}],groups:['A','B','C','D'],publicScores:true})
 try{
  await f.start();await f.openUnit('1')
  await f.submit('A','1',[short('1','甲',1)]);await f.submit('B','1',[short('1','乙',3)]);await f.submit('C','1',[short('1','丙',2)]);await f.submit('D','1',[short('1','丁',2)])
  await f.closeUnit('1')
  await f.judge('A','1','correct');await f.judge('B','1','incorrect');await f.judge('C','1','correct')
  // A 1+4=5, C 2+2=4, D pending 0 → provisional, B −3.
  const board=(await f.leaderboard('B')).json()
  expect(board.provisional).toBe(true)
  expect(board.rows.map((r:Record<string,unknown>)=>Object.keys(r).sort().join())).toEqual(Array(4).fill('groupName,rank,speedScore,totalScore,wagerScore'))
  expect(board.rows.map((r:{groupName:string;totalScore:number;rank:number})=>[r.groupName,r.totalScore,r.rank])).toEqual([['A',5,1],['C',4,2],['D',0,3],['B',-3,4]])
  await f.judge('D','1','correct');await f.judge('B','1','correct')
  // All correct in receipt order A,B,C,D: speed 4/2/1/0 → A 1+4=5, B 3+2=5, C 2+1=3, D 2+0=2.
  const tied=(await f.leaderboard('A')).json()
  expect(tied.provisional).toBe(false)
  expect(tied.rows.map((r:{totalScore:number;rank:number})=>[r.totalScore,r.rank])).toEqual([[5,1],[5,1],[3,3],[2,4]])
  // Open single-choice unit: auto results and wagers stay hidden and do not bump the public version.
  const version=tied.publicVersion
  await f.openUnit('2')
  await f.setTime('UPDATE question_unit SET priority_until=0 WHERE activity_id=?',[f.id])
  await f.submit('A','2',[choice('2','a',3)])
  const hidden=(await f.leaderboard('C')).json()
  expect(hidden.publicVersion).toBe(version)
  expect(hidden.rows.find((r:{groupName:string})=>r.groupName==='A').totalScore).toBe(5)
  expect(JSON.stringify(hidden)).not.toMatch(/answer|wager"|option|google|sub|progress|submitted/i)
  await f.closeUnit('2')
  const published=(await f.leaderboard('C')).json()
  expect(published.publicVersion).toBe(version+1)
  expect(published.rows.find((r:{groupName:string})=>r.groupName==='A').totalScore).toBe(12)
  // A member of another activity on the same server cannot read this board; no session at all is refused.
  const second=await seedHistoricalActivity(f.db,f.owner.cookie,{name:'另一場',requestId:randomUUID(),rulesVersion:'classroom-v1'})
  await f.req(`/teacher/activities/${second.activityId}/questions`,{questionNo:'1',unitId:'1',ordinal:0,content:'題',kind:'short',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  const outsider=await f.req('/student/activities/join',{activityCode:second.activityCode,groupName:'外人',groupPassword:'group-test-password',confirmCreate:true},undefined,'student')
  expect((await f.req(`/student/activities/${f.id}/leaderboard`,undefined,f.responseCookie(outsider),'student')).statusCode).toBe(403)
  expect((await f.req(`/student/activities/${f.id}/leaderboard`,undefined,undefined,'student')).statusCode).toBe(401)
  expect((await f.req(`${f.base}/leaderboard`,undefined,f.other.cookie)).statusCode).toBe(404)
 }finally{await f.close()}
},30000)

test('public settings: disabled boards refuse; the switch is frozen after start; all mode keeps open units hidden while closed ones publish',async()=>{
 const f=await classroomFlow({opening:'all',priority:'none',questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A','B'],publicScores:false})
 try{
  expect((await f.leaderboard('A')).json().code).toBe('PUBLIC_SCORES_DISABLED')
  expect((await f.rules({publicScoresEnabled:true})).statusCode).toBe(200)
  await f.start()
  // Frozen: no change after start, even back to disabled.
  expect((await f.rules({publicScoresEnabled:false})).json().code).toBe('WRONG_PHASE')
  await f.submit('A','1',[short('1','甲',2)]);await f.submit('A','2',[short('2','乙',3)])
  await f.closeUnit('1');await f.judge('A','1','correct')
  const board=(await f.leaderboard('B')).json()
  // Only unit 1 is published: 2+4=6. Unit 2 (still open) contributes nothing.
  expect(board.rows.find((r:{groupName:string})=>r.groupName==='A').totalScore).toBe(6)
  await f.judge('A','2','correct').catch(()=>undefined)
  expect((await f.leaderboard('B')).json().rows.find((r:{groupName:string})=>r.groupName==='A').totalScore).toBe(6)
 }finally{await f.close()}
},20000)

test('old activities keep their original result pages: legacy ranking still answers without 006 fields',async()=>{
 const f=await classroomFlow({questions:[],rules:false})
 try{
  const legacy=await seedHistoricalActivity(f.db,f.owner.cookie,{name:'舊',requestId:randomUUID()})
  await f.db.execute([{sql:"INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL)",params:[legacy.activityId]}])
  const joined=await f.req('/student/activities/join',{activityCode:legacy.activityCode,groupName:'甲'},undefined,'student')
  await f.req(`/teacher/activities/${legacy.activityId}/start`,{},f.owner.cookie);await f.req(`/teacher/activities/${legacy.activityId}/end`,{},f.owner.cookie)
  const ranking=await f.req(`/student/activities/${legacy.activityId}/ranking`,undefined,f.responseCookie(joined),'student')
  expect(ranking.statusCode).toBe(200)
  expect(JSON.stringify(ranking.json())).not.toMatch(/speedScore|publicVersion/)
  expect((await f.req(`/student/activities/${legacy.activityId}/leaderboard`,undefined,f.responseCookie(joined),'student')).statusCode).toBe(404)
 }finally{await f.close()}
},20000)
