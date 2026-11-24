import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'

test('a US1 rejudgment changes who is lowest for the next unit, and every output shows the new totals immediately',async()=>{
 const f=await classroomFlow({questions:[{questionNo:'1'},{questionNo:'2'}],groups:['A','B','C']})
 try{
  await f.start();await f.openUnit('1')
  await f.submit('A','1',[short('1','甲',3)]);await f.submit('B','1',[short('1','乙',0)]);await f.submit('C','1',[short('1','丙',1)])
  await f.closeUnit('1')
  for(const g of ['A','B','C'])await f.judge(g,'1','correct')
  // A 3+4=7, B 0+2=2, C 1+1=2 → B and C tie lowest.
  expect(await f.totals()).toEqual({A:7,B:2,C:2})
  // Teacher corrects A to wrong: A −3, B moves up to the 4-point slot (4), C gets 2 → A alone is lowest.
  await f.judge('A','1','incorrect')
  expect(await f.totals()).toEqual({A:-3,B:4,C:3})
  const board=(await f.leaderboard()).json()
  expect(board.rows.map((r:{groupName:string;totalScore:number;rank:number})=>[r.groupName,r.totalScore,r.rank])).toEqual([['B',4,1],['C',3,2],['A',-3,3]])
  expect((await f.studentView('A')).totalScore).toBe(-3)
  await f.openUnit('2')
  expect(await f.eligible('2')).toEqual(['A'])
 }finally{await f.close()}
},20000)

test('all mode with a previous source: one fixed eligibility for every unit and one deadline; groups joining after start have none',async()=>{
 const previous=await classroomFlow({questions:[{questionNo:'1'}],groups:['甲','乙']})
 try{
  await previous.start();await previous.openUnit('1')
  await previous.submit('甲','1',[short('1','錯',2)]);await previous.closeUnit('1');await previous.judge('甲','1','incorrect');await previous.end()
  const source=await previous.teacherView()
  const next=(await previous.req('/teacher/activities',{name:'全題',requestId:randomUUID(),rulesVersion:'classroom-v1',durationSeconds:300},previous.owner.cookie)).json(),base=`/teacher/activities/${next.activityId}`
  for(const [ordinal,no] of ['1','2','3'].entries()){const [a]=await previous.db.execute<[{revision:number}]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[next.activityId],mode:'get'}]);await previous.req(base+'/questions',{questionNo:no,unitId:no,ordinal,content:'題',kind:'short',expectedRevision:a.revision,requestId:randomUUID()},previous.owner.cookie)}
  const join=async(name:string)=>previous.req('/student/activities/join',{activityCode:next.activityCode,groupName:name,groupPassword:'group-test-password',confirmCreate:true},undefined,'student')
  const X=(await join('X')).json().groupId,Y=(await join('Y')).json().groupId
  const sourceGroup=(name:string)=>source.groups.find((g:{name:string})=>g.name===name).id
  expect((await previous.put(base+'/rules',{openingMode:'all',priorityPolicy:'previous-final',previousActivityId:previous.id,previousResultRevision:source.resultRevision,groupMappings:[{groupId:X,sourceGroupId:sourceGroup('甲')},{groupId:Y,sourceGroupId:sourceGroup('乙')}],publicScoresEnabled:false,liveSheetEnabled:false,expectedRevision:0,requestId:randomUUID()})).statusCode).toBe(200)
  await previous.req(base+'/start',{},previous.owner.cookie)
  const late=(await join('Late')).json().groupId
  const [rows]=await previous.db.execute<[{unit:string;group:string;until:number;opened:number}[]]>([{sql:'SELECT s.unit_id AS unit,p.group_id AS "group",s.priority_until AS until,s.opened_at AS opened FROM unit_priority_snapshot s JOIN unit_priority_group p USING(activity_id,unit_id) WHERE s.activity_id=? ORDER BY s.unit_id',params:[next.activityId],mode:'all'}])
  expect(rows.map(r=>[r.unit,r.group])).toEqual([['1',X],['2',X],['3',X]])
  expect(new Set(rows.map(r=>r.until)).size).toBe(1);expect(rows[0].until-rows[0].opened).toBe(3000)
  expect(rows.some(r=>r.group===late)).toBe(false)
  const [a]=await previous.db.execute<[{deadline:number;opened:number}]>([{sql:'SELECT deadline_at AS deadline,opened_at AS opened FROM activity WHERE id=?',params:[next.activityId],mode:'get'}])
  expect(a.deadline-a.opened).toBe(300_000)
 }finally{await previous.close()}
},20000)
