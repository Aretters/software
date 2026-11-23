import {test,expect} from 'vitest'
import {gradingHttp} from '../fixtures/enhancements/grading'

test('individual rejudgment redistributes speed across groups and all result outputs share the new revision',async()=>{
 const f=await gradingHttp()
 try{
  for(let i=0;i<5;i++)expect((await f.judge(i,'correct',0)).statusCode).toBe(200)
  const before=(await f.req(f.base+'/ranking',undefined,f.owner.cookie)).json()
  expect(before.resultRevision).toBe(5)
  expect((await f.judge(0,'incorrect',1)).statusCode).toBe(200)
  const rank=(await f.req(f.base+'/ranking',undefined,f.owner.cookie)).json()
  expect(rank.resultRevision).toBe(6)
  expect(rank.rows.map((g:{name:string;totalScore:number;rank:number})=>[g.name,g.totalScore,g.rank])).toEqual([['B',4,1],['C',4,1],['E',3,3],['D',2,4],['A',-3,5]])
  const csv=await f.req(f.base+'/results.csv',undefined,f.owner.cookie)
  expect(csv.headers['x-result-revision']).toBe('6');expect(csv.body.startsWith('\uFEFF')).toBe(true)
  expect(csv.body).toContain('A,答案A,1,A,correct,B,incorrect,3,-3,0,-3,,6')
  const report=(await f.req(f.base+`/groups/${f.groups[0].id}/report`,undefined,f.owner.cookie)).json()
  expect(report.resultRevision).toBe(6);expect(report.rows[0]).toMatchObject({wagerScore:-3,speedScore:0,score:-3,formalWinner:false})
  const replay=(await f.req(f.base+'/replay?questionNo='+encodeURIComponent('1（1）'),undefined,f.owner.cookie)).json()
  expect(replay.resultRevision).toBe(6);expect(replay.events.map((e:{receiptSeq:number})=>e.receiptSeq)).toEqual([1,3,5,7,9]);expect(replay.events.filter((e:{formalWinner:boolean})=>e.formalWinner).map((e:{groupName:string})=>e.groupName)).toEqual(['B'])
  expect(replay.events.map((e:{totalScore:number})=>e.totalScore)).toEqual([-3,4,4,2,3])
  const [judgments]=await f.db.execute([{sql:'SELECT group_id,revision FROM judgment WHERE activity_id=? AND question_no=? ORDER BY group_id',params:[f.id,'1（1）'],mode:'all'}])
  expect((judgments as {group_id:string;revision:number}[]).find(g=>g.group_id===f.groups[1].id)?.revision).toBe(1)
 }finally{await f.close()}
},15000)
