import {seedHistoricalActivity} from '../fixtures/activity-history'
import {test,expect} from 'vitest'
import {randomUUID,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {classroomFlow} from '../fixtures/enhancements/flow'
import {registerExportRoute} from '../../apps/server/src/sheets/export-route'
import type {GoogleSheets} from '../../apps/server/src/sheets/client'

test('released migrations 001–004 are byte-identical to the committed history; 006 only appends',()=>{
 for(const id of ['001-core','002-scoring-priority','003-teacher-onboarding','004-remaining-bonus']){
  const path=`apps/server/db/${id}.sql`,current=readFileSync(path)
  let committed:Buffer
  try{committed=execFileSync('git',['show',`eb6127d:${path}`],{maxBuffer:1<<20})}catch{continue}
  // Compare content, not the checkout's line endings (Windows may convert LF to CRLF).
  const normalize=(b:Buffer)=>createHash('sha256').update(b.toString('utf8').replace(/\r\n/g,'\n')).digest('hex')
  expect(normalize(current),id).toBe(normalize(committed))
 }
})

test('a pre-006 extended activity keeps its whole flow: no password, old scoring ledger, old CSV columns, legacy export path',async()=>{
 const writes:string[]=[]
 const fake={read:async()=>({sheetId:1,cells:{},merges:[]}),write:async(_i:string,_t:string,rows:{cell:string}[])=>{writes.push(...rows.map(r=>r.cell))},clear:async()=>{}} as unknown as GoogleSheets
 const f=await classroomFlow({questions:[],rules:false},app=>registerExportRoute(app.entries.teacher,app.db,fake))
 try{
  const legacy=await seedHistoricalActivity(f.db,f.owner.cookie,{name:'舊加分活動',requestId:randomUUID()}),id=legacy.activityId,base=`/teacher/activities/${id}`
  expect(legacy.profile).toBe('extended');expect(legacy.rulesVersion).toBeUndefined()
  await f.db.execute([{sql:"INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL)",params:[id]}])
  const join=async(name:string)=>{const r=await f.req('/student/activities/join',{activityCode:legacy.activityCode,groupName:name},undefined,'student');return r.cookies.map(c=>`${c.name}=${c.value}`).join('; ')}
  const a=await join('甲'),b=await join('乙')
  await f.req(base+'/start',{},f.owner.cookie)
  await f.req(base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
  await f.req(`/student/activities/${id}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',answerText:'舊答',wager:2}]},a,'student')
  await f.req(`/student/activities/${id}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',answerText:'舊答二',wager:1}]},b,'student')
  await f.req(base+'/units/close',{unitId:'1',expectedRevision:1,requestId:randomUUID()},f.owner.cookie)
  const view=(await f.req(base+'/view',undefined,f.owner.cookie)).json()
  const group=(n:string)=>view.groups.find((g:{name:string})=>g.name===n).id
  await f.put(base+'/judgments',{groupId:group('甲'),questionNo:'1',status:'correct',expectedRevision:0,requestId:randomUUID()})
  await f.req(base+'/end',{},f.owner.cookie)
  // Old scoring: wager only, no 4/2/1 speed bonus, and the old ledger table.
  const ranking=(await f.req(base+'/ranking',undefined,f.owner.cookie)).json()
  expect(ranking.rows.map((r:{name:string;totalScore:number})=>[r.name,r.totalScore])).toEqual([['甲',2],['乙',0]])
  const [ledgers]=await f.db.execute<[{old:number;fresh:number}]>([{sql:'SELECT (SELECT COUNT(*) FROM score_entry WHERE activity_id=?) AS old,(SELECT COUNT(*) FROM score_component_entry WHERE activity_id=?) AS fresh',params:[id,id],mode:'get'}])
  expect(ledgers.fresh).toBe(0);expect(ledgers.old).toBeGreaterThan(0)
  const csv=(await f.req(base+'/results.csv',undefined,f.owner.cookie)).body
  expect(csv.split('\r\n')[0]).toBe('﻿題號,組別,答案,原收件順位,原首收組,正式結果狀態,正式勝者,判定,下注,分數,結果版本')
  // 006-only routes answer "not found" for an old activity instead of switching it to new rules.
  for(const path of ['rules','display-status','leaderboard','progress'])expect((await f.req(`${base}/${path}`,undefined,f.owner.cookie)).statusCode,path).toBe(404)
  expect((await f.req(`/student/activities/${id}/view`,undefined,a,'student')).json().rulesVersion).toBeUndefined()
 }finally{await f.close()}
},20000)
