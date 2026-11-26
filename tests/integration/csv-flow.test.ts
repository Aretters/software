import {seedHistoricalActivity} from '../fixtures/activity-history'
import {test,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {testApp} from '../fixtures/teacher-onboarding/app';
import {registerBonusRoutes} from '../../apps/server/src/http/bonus-routes';
import {registerLiveRoutes} from '../../apps/server/src/http/live-routes';
import {registerEndRoute} from '../../apps/server/src/http/end-route';
import {ReceiveQueue} from '../../apps/server/src/admission/fifo';
test('owner login, activity, raw submissions, end and CSV preserve original data and order',async()=>{
 const a=testApp(),queue=new ReceiveQueue();registerBonusRoutes(a.entries,a.db);registerLiveRoutes(a.entries,a.db,queue);registerEndRoute(a.entries.teacher,a.db,queue);
 try{
 const user=await a.account(),created=await seedHistoricalActivity(a.db,user.cookie,{name:'CSV流程',requestId:randomUUID()}),id=created.activityId;
 await a.db.execute([{sql:"UPDATE activity SET mode='legacy',bonus_profile='base' WHERE id=?",params:[id]},{sql:"INSERT INTO activity_group VALUES (?,'g','測試組','測試組')",params:[id]},{sql:"INSERT INTO question VALUES (?,'1','1',NULL,0,0,0,NULL)",params:[id]}],true);
 expect((await a.req(`/teacher/activities/${id}/start`,{},user.cookie)).statusCode).toBe(200);
 await a.db.operation('submit',{id,group:'g',questionNo:'1',answer:'流程答案',time:Date.now()});
 expect((await a.req(`/teacher/activities/${id}/end`,{},user.cookie)).statusCode).toBe(200);
 const response=await a.req(`/teacher/activities/${id}/results.csv`,undefined,user.cookie);expect(response.statusCode).toBe(200);
 const lines=response.body.replace(/^\uFEFF/,'').trim().split('\r\n');expect(lines).toHaveLength(2);expect(lines[1].split(',').slice(0,7)).toEqual(['1','測試組','流程答案','1','測試組','correct','測試組']);
 const [raw]=await a.db.execute([{sql:'SELECT answer_text,receipt_seq FROM submission WHERE activity_id=?',params:[id],mode:'get'}]);expect(raw).toEqual({answer_text:'流程答案',receipt_seq:1});
 }finally{await a.close()}
});
