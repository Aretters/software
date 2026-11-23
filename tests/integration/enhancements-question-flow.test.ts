import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {classroomHttp,responseCookie} from '../fixtures/enhancements/http'

test('manual mixed unit accepts atomically, hides auto scores until close, then shares wager/speed CSV and reports',async()=>{
  const f=await classroomHttp()
  try{
    const base=`/teacher/activities/${f.id}`
    expect((await f.put(base+'/rules',{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:true,liveSheetEnabled:false,expectedRevision:0,requestId:randomUUID()})).statusCode).toBe(200)
    expect((await f.addQuestion({questionNo:'1（1）',unitId:'1',ordinal:0,content:'選午餐',kind:'single-choice',options:[{optionId:'a',text:'便當'},{optionId:'b',text:'麵'}],correctOptionId:'a'})).statusCode).toBe(201)
    expect((await f.addQuestion({questionNo:'1（2）',unitId:'1',ordinal:1,content:'請說明',kind:'short'})).statusCode).toBe(201)
    const cookies:string[]=[]
    for(const group of ['A','B','C','D','E']){const joined=await f.join(group);expect(joined.statusCode).toBe(201);cookies.push(responseCookie(joined))}
    expect((await f.req(base+'/start',{},f.owner.cookie)).statusCode).toBe(200)
    expect((await f.req(base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(200)
    const wagers=[3,0,2,1,3],receipts:object[]=[]
    for(const [index,cookie] of cookies.entries()){
      const body={unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（2）',answerText:'原因',wager:0},{questionNo:'1（1）',optionId:index?'a':'b',wager:wagers[index]}]};receipts.push(body)
      expect((await f.req(`/student/activities/${f.id}/batches`,body,cookie,'student')).statusCode).toBe(200)
    }
    const studentView=(await f.req(`/student/activities/${f.id}/view`,undefined,cookies[0],'student')).json()
    expect(studentView.totalScore).toBe(0)
    expect(studentView.submissions[0].status).toBeUndefined()
    expect(JSON.stringify(studentView)).not.toMatch(/correctOptionId|resultRevision|submissionRevision|groupCount/)
    expect((await f.req(base+'/units/close',{unitId:'1',expectedRevision:1,requestId:randomUUID()},f.owner.cookie)).statusCode).toBe(200)
    const [scores]=await f.db.execute([{sql:'SELECT group_id,wager_score,speed_score FROM score_component_state WHERE question_no=? ORDER BY group_id',params:['1（1）'],mode:'all'}])
    expect((scores as {wager_score:number;speed_score:number}[]).map(r=>r.wager_score+r.speed_score).sort((a,b)=>a-b)).toEqual([-3,2,3,4,4])
    const leaderboard=await f.req(`/student/activities/${f.id}/leaderboard`,undefined,cookies[0],'student')
    expect(leaderboard.statusCode).toBe(200)
    expect(leaderboard.json().rows.map((r:{totalScore:number})=>r.totalScore)).toEqual([4,4,3,2,-3])
    const [result]=await f.db.execute([{sql:'SELECT result_revision FROM activity WHERE id=?',params:[f.id],mode:'get'}]);expect(result).toEqual({result_revision:1})
    expect((await f.req(base+'/end',{},f.owner.cookie)).statusCode).toBe(200)
    expect((await f.req(`/student/activities/${f.id}/batches`,receipts[0],cookies[0],'student')).statusCode).toBe(200)
    const csv=await f.req(base+'/results.csv',undefined,f.owner.cookie)
    expect(csv.statusCode).toBe(200);expect(csv.body).toContain('押注分,搶答分,合計')
    const report=await f.req(`/student/activities/${f.id}/report`,undefined,cookies[0],'student')
    expect(report.statusCode).toBe(200);expect(report.json().rows[0].wagerScore).toBe(-3)
    const list=(await f.req(base+'/questions',undefined,f.owner.cookie)).json()
    const beforeVersion=report.json().publicVersion
    const ref=await f.put(base+'/questions/'+encodeURIComponent('1（1）')+'/reference',{referenceAnswer:'老師解說',expectedRevision:list.items[0].revision,requestId:randomUUID()})
    expect(ref.statusCode).toBe(200)
    const updated=(await f.req(`/student/activities/${f.id}/report`,undefined,cookies[0],'student')).json()
    expect(updated.rows[0].referenceAnswer).toBe('老師解說');expect(updated.publicVersion).toBeGreaterThan(beforeVersion)
    const [unchanged]=await f.db.execute([{sql:'SELECT result_revision FROM activity WHERE id=?',params:[f.id],mode:'get'}]);expect(unchanged).toEqual(result)
    const replay=(await f.req(`/student/activities/${f.id}/replay?questionNo=${encodeURIComponent('1（1）')}`,undefined,cookies[0],'student')).json()
    expect(replay.events[0].wagerScore).toBe(-3)
    const ownerReplay=(await f.req(base+`/replay?questionNo=${encodeURIComponent('1（1）')}`,undefined,f.owner.cookie)).json()
    expect(ownerReplay.events[0].wagerScore).toBe(-3)

  }finally{await f.close()}
},15000)

test('illegal complete-set answers do not consume any receipt or partial answer; missing key prevents start',async()=>{
  const f=await classroomHttp()
  try{
    const invalid=await f.addQuestion({questionNo:'1',unitId:'1',ordinal:0,content:'題目',kind:'single-choice',options:[{optionId:'a',text:'甲'},{optionId:'b',text:'乙'}]})
    expect(invalid.statusCode).toBe(400)
    const [count]=await f.db.execute([{sql:'SELECT COUNT(*) AS n FROM question WHERE activity_id=?',params:[f.id],mode:'get'}]);expect(count).toEqual({n:0})
    expect((await f.req(`/teacher/activities/${f.id}/start`,{},f.owner.cookie)).statusCode).toBe(400)
  }finally{await f.close()}
})


test('private-score classroom replay omits other-group components while teacher retains them',async()=>{
  const f=await classroomHttp()
  try{
    const base=`/teacher/activities/${f.id}`
    await f.addQuestion({questionNo:'1',unitId:'1',ordinal:0,content:'選擇',kind:'single-choice',options:[{optionId:'a',text:'甲'},{optionId:'b',text:'乙'}],correctOptionId:'a'})
    const cookie=responseCookie(await f.join('A'))
    await f.req(base+'/start',{},f.owner.cookie)
    await f.req(base+'/units/open',{unitId:'1',expectedRevision:0,requestId:randomUUID()},f.owner.cookie)
    expect((await f.req(`/student/activities/${f.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1',optionId:'a',wager:3}]},cookie,'student')).statusCode).toBe(200)
    await f.req(base+'/end',{},f.owner.cookie)
    const replay=await f.req(`/student/activities/${f.id}/replay?questionNo=1`,undefined,cookie,'student')
    expect(replay.statusCode).toBe(200)
    expect(JSON.stringify(replay.json())).not.toMatch(/wagerScore|speedScore|totalScore|pendingSpeedReason|resultRevision/)
    const teacher=(await f.req(base+'/replay?questionNo=1',undefined,f.owner.cookie)).json()
    expect(teacher.events[0].wagerScore).toBe(3)
  }finally{await f.close()}
})
