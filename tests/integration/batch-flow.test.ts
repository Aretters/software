import {seedHistoricalActivity} from '../fixtures/activity-history'
import {test,expect} from 'vitest';import {randomUUID} from 'node:crypto';import {testApp} from '../fixtures/teacher-onboarding/app';import {ReceiveQueue} from '../../apps/server/src/admission/fifo';import {registerUnitRoutes} from '../../apps/server/src/http/unit-routes';import {registerLiveRoutes} from '../../apps/server/src/http/live-routes';import {registerEndRoute} from '../../apps/server/src/http/end-route';import {registerViewRoutes} from '../../apps/server/src/http/view-routes';
test('extended group opens atomically, rejects single bypass, restores views and closes once',async()=>{const a=testApp(),q=new ReceiveQueue();registerUnitRoutes(a.entries,a.db,q);registerLiveRoutes(a.entries,a.db,q);registerEndRoute(a.entries.teacher,a.db,q);registerViewRoutes(a.entries,a.db);try{
 const owner=await a.account(),other=await a.account();const activity=await seedHistoricalActivity(a.db,owner.cookie,{name:'題組流程',requestId:randomUUID()}),id=activity.activityId;
 await a.db.execute([{sql:"UPDATE activity SET bonus_profile='extended' WHERE id=?",params:[id]},{sql:"INSERT INTO question VALUES (?,'1（1）','1','1',0,0,1,NULL),(?,'1（2）','1','2',0,1,1,NULL)",params:[id,id]}],true);
 const join=await a.req('/student/activities/join',{activityCode:activity.activityCode,groupName:'甲'},undefined,'student');const cookie=join.cookies.map(c=>`${c.name}=${c.value}`).join('; ');
 expect((await a.req(`/teacher/activities/${id}/start`,{},owner.cookie)).statusCode).toBe(200);
 const body={unitId:'1',requestId:randomUUID(),expectedRevision:0};expect((await a.req(`/teacher/activities/${id}/units/open`,body,other.cookie)).statusCode).toBe(404);expect((await a.req(`/teacher/activities/${id}/units/open`,body,owner.cookie)).statusCode).toBe(200);
 expect((await a.req(`/student/activities/${id}/submissions`,{questionNo:'1（1）',answerText:'繞過',wager:1},cookie,'student')).statusCode).toBe(409);
 const payload={unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（1）',answerText:'甲',wager:0},{questionNo:'1（2）',answerText:'乙',wager:3}]};expect((await a.req(`/student/activities/${id}/batches`,payload,cookie,'student')).statusCode).toBe(200);
 const view=(await a.req(`/student/activities/${id}/view`,undefined,cookie,'student')).json();expect(view.submissions).toHaveLength(2);expect(view.currentUnit.questionNos).toEqual(['1（1）','1（2）']);expect(view.submissionVersions).toBeUndefined();
 expect((await a.req(`/teacher/activities/${id}/units/close`,{unitId:'1',requestId:randomUUID(),expectedRevision:1},owner.cookie)).statusCode).toBe(200);
 expect((await a.req(`/teacher/activities/${id}/end`,{},owner.cookie)).statusCode).toBe(200);const [rows]=await a.db.execute([{sql:'SELECT status FROM question_round WHERE activity_id=?',params:[id],mode:'all'}]);expect(rows).toEqual([{status:'closed'},{status:'closed'}]);
 }finally{await a.close()}});

