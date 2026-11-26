import {test,expect,vi} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'
import {GoogleSheets} from '../../apps/server/src/sheets/client'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'
import {parseGuidedNotes} from '../../apps/server/src/sheets/import'

// Second OpenSpec comparison (2026-11-26).

test('F-12: after the end students see every question winner and answer, or 待批改／無組答對／無人作答, plus the full ranking',async()=>{
 const f=await classroomFlow({edition:2,opening:'all',publicScores:false,questions:[{questionNo:'1'},{questionNo:'2'},{questionNo:'3'},{questionNo:'4'}],groups:['甲','乙']})
 try{
  await f.start()
  await f.submit('甲','1',[short('1','氧氣',1)]);await f.submit('乙','2',[short('2','錯',1)])
  await new Promise(r=>setTimeout(r,1100))
  await f.submit('甲','3',[short('3','待批',1)])
  await f.end()
  await f.judge('甲','1','correct');await f.judge('乙','2','incorrect')
  const view=await f.studentView('乙')
  expect(view.results).toEqual([
   {questionNo:'1',groupName:'甲',answerText:'氧氣',state:'correct',submitted:true},
   {questionNo:'2',groupName:null,answerText:null,state:'none',submitted:true},
   {questionNo:'3',groupName:null,answerText:null,state:'pending',submitted:true},
   {questionNo:'4',groupName:null,answerText:null,state:'none',submitted:false},
  ])
  // Public scores were off, but once the activity has ended every participant sees the full ranking.
  const board=await f.leaderboard('乙')
  expect(board.statusCode).toBe(200)
  expect(board.json().rows.map((r:{groupName:string})=>r.groupName)).toEqual(['甲','乙'])
 }finally{await f.close()}
},30000)

test('students see no other group results before the end; edition 1 public scores stay opt-in',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'}],groups:['甲'],publicScores:false})
 try{
  expect((await f.studentView('甲')).results).toBeUndefined()
  await f.start();await f.end()
  expect((await f.leaderboard('甲')).statusCode).toBe(409)
 }finally{await f.close()}
},30000)

test('new activities default to all-at-once with no priority; sequential start opens the first question',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A'],rules:false})
 try{
  expect((await f.req(f.base+'/rules',undefined,f.owner.cookie)).json()).toMatchObject({openingMode:'all',priorityPolicy:'none'})
 }finally{await f.close()}
 const s=await classroomFlow({edition:2,questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A']})
 try{
  await s.start()
  expect((await s.teacherView()).units.map((u:{status:string})=>u.status)).toEqual(['open','pending'])
  expect((await s.submit('A','1',[short('1','a',0)])).statusCode).toBe(200)
 }finally{await s.close()}
},30000)

test('edition 2 previous source: pending answers allowed, totals taken from the source at start',async()=>{
 const previous=await classroomFlow({edition:2,opening:'all',questions:[{questionNo:'1'},{questionNo:'2'}],groups:['甲','乙']})
 try{
  await previous.start()
  await previous.submit('甲','1',[short('1','a',3)]);await previous.submit('乙','1',[short('1','b',1)])
  await previous.end()
  await previous.judge('甲','1','correct') // 乙 stays pending
  const sources=(await previous.req('/teacher/activities',{name:'下一場',requestId:randomUUID()},previous.owner.cookie)).json()
  const base=`/teacher/activities/${sources.activityId}`
  const listed=(await previous.req(base+'/previous-score-sources',undefined,previous.owner.cookie)).json().items
  expect(listed.map((s:{activityId:string})=>s.activityId)).toContain(previous.id)
  const [a]=await previous.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[sources.activityId],mode:'get'}])
  await previous.req(base+'/questions',{questionNo:'1',unitId:'1',ordinal:0,content:'題',kind:'short',expectedRevision:a.revision,requestId:randomUUID()},previous.owner.cookie)
  const source=await previous.teacherView()
  expect((await previous.put(base+'/rules',{openingMode:'all',priorityPolicy:'previous-final',previousActivityId:previous.id,previousResultRevision:source.resultRevision,previousAutoMatch:true,publicScoresEnabled:false,liveSheetEnabled:false,expectedRevision:0,requestId:randomUUID()})).statusCode).toBe(200)
  const join=async(name:string)=>previous.req('/student/activities/join',{activityCode:sources.activityCode,groupName:name,groupPassword:'group-test-password',confirmCreate:true},undefined,'student')
  const 甲=(await join('甲')).json().groupId,乙=(await join('乙')).json().groupId
  // Grading after the rules were saved still counts: 乙 is judged correct now (1 + 2 speed = 3 < 甲 3 + 4 = 7).
  await previous.judge('乙','1','correct')
  expect((await previous.req(base+'/start',{},previous.owner.cookie)).statusCode).toBe(200)
  const [rows]=await previous.db.execute<[{group_id:string;final_total:number}[]]>([{sql:'SELECT group_id,final_total FROM previous_group_mapping WHERE activity_id=? ORDER BY final_total',params:[sources.activityId],mode:'all'}])
  expect(rows).toEqual([{group_id:乙,final_total:3},{group_id:甲,final_total:7}])
  const [eligible]=await previous.db.execute<[{group_id:string}[]]>([{sql:'SELECT DISTINCT group_id FROM unit_priority_group WHERE activity_id=?',params:[sources.activityId],mode:'all'}])
  expect(eligible).toEqual([{group_id:乙}])
 }finally{await previous.close()}
},30000)

test('quick setup creates questions 1..N with blank text; existing numbers stay; blank text is allowed in edition 2',async()=>{
 const f=await classroomFlow({edition:2,questions:[{questionNo:'2',content:'原本的第二題'}],rules:false})
 try{
  const [a]=await f.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  const r=await f.req(f.base+'/questions/bulk',{count:3,expectedRevision:a.revision,requestId:randomUUID()},f.owner.cookie)
  expect(r.statusCode,r.body).toBe(200)
  expect(r.json().created).toBe(2)
  const items=(await f.req(f.base+'/questions',undefined,f.owner.cookie)).json().items as {questionNo:string;content:string;kind:string}[]
  expect(items.map(q=>[q.questionNo,q.content.trim(),q.kind]).sort()).toEqual([['1','','short'],['2','原本的第二題','short'],['3','','short']])
  const [b]=await f.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[f.id],mode:'get'}])
  expect((await f.req(f.base+'/questions/bulk',{count:101,expectedRevision:b.revision,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(400)
  expect((await f.req(f.base+'/questions',{questionNo:'4',unitId:'4',ordinal:9,content:'   ',kind:'short',expectedRevision:b.revision,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(201)
 }finally{await f.close()}
},30000)

test('import: 答案 header, {{Q:題號}} markers (single and group), marker errors, and preview without a count',()=>{
 const headed=parseGuidedNotes({sheetId:1,cells:{B2:'題號',D2:'答案',B3:1,B4:2},merges:[]},null)
 expect(headed.questions.map(q=>[q.questionNo,q.cell])).toEqual([['1','D3'],['2','D4']])
 const marked=parseGuidedNotes({sheetId:1,cells:{A1:'自訂學習單',C5:'{{Q:2.2}}',C3:'{{Q:1}}',C4:'{{Q:2（1）}}'},merges:[]},3)
 expect(marked.questions.map(q=>[q.questionNo,q.cell])).toEqual([['1','C3'],['2（1）','C4'],['2（2）','C5']])
 expect(()=>parseGuidedNotes({sheetId:1,cells:{C3:'{{Q:1}}',C4:'{{Q:1}}'},merges:[]},null)).toThrow('重複')
 expect(()=>parseGuidedNotes({sheetId:1,cells:{C3:'{{Q:1'},merges:[]},null)).toThrow('格式不正確')
 expect(()=>parseGuidedNotes({sheetId:1,cells:{C3:'{{Q:2}}',C4:'{{Q:2.1}}'},merges:[]},null)).toThrow('不完整')
 expect(()=>parseGuidedNotes({sheetId:1,cells:{C3:'{{Q:1}}'},merges:[]},2)).toThrow('預期 2 題')
})

test('an empty spreadsheet allowlist lets the teacher open any sheet their own authorization can read; a configured list still restricts',async()=>{
 const oauth=new DesktopSheetsOAuth()
 vi.spyOn(oauth,'bearerToken','get').mockReturnValue('test-token')
 const fetch=vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({sheets:[{properties:{sheetId:3,title:'學習單'},merges:[],data:[{startRow:0,startColumn:0,rowData:[]}]}]}))
 await expect(new GoogleSheets(oauth,'',fetch).read('ta-test-copy','學習單')).resolves.toMatchObject({sheetId:3})
 await expect(new GoogleSheets(oauth,'only-this',fetch).read('ta-test-copy','學習單')).rejects.toThrow('核准清單')
})
