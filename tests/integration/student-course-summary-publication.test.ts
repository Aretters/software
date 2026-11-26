import {test,expect} from 'vitest'
import {summaryFixture} from './fixtures/student-course-summary'
import {jar} from '../fixtures/enhancements/identity'
test('[009-ROW4] unpublished judgments stay private; teaching accounts do not gain leaderboard access',async()=>{
 const x=await summaryFixture()
 try{
  const id=await x.activity('未公布',true,false,3,4,'unjudged')
  expect((await x.detail()).json().mySummary).toMatchObject({publishedTotalScore:0,provisional:false,activities:[{publication:'unpublished',totalScore:null}]})
  await x.f.db.execute([{sql:'UPDATE score_component_state SET wager_score=-3 WHERE activity_id=?',params:[id]}])
  expect((await x.detail()).json().mySummary.publishedTotalScore).toBe(0)
  const ownerStudent=jar();await x.f.signIn('student','login','sub-summary-owner',ownerStudent)
  expect((await x.detail(ownerStudent.header)).statusCode).toBe(404)
  await x.f.db.execute([{sql:"INSERT INTO teacher_grant SELECT id,'fixture',1 FROM google_identity WHERE sub='sub-summary-student'"}])
  const body=(await x.detail()).json();expect(body.leaderboard).toBeNull();expect(body.mySummary.groupId).toBe(x.group.groupId)
 }finally{await x.f.close()}
},30000)
