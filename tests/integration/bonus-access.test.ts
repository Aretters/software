import {test,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {testApp} from '../fixtures/teacher-onboarding/app';
import {registerBonusRoutes} from '../../apps/server/src/http/bonus-routes';
test('bonus CSV enforces owner, results phase, query whitelist and entry role',async()=>{
 const a=testApp();registerBonusRoutes(a.entries,a.db);try{
 const owner=await a.account(),other=await a.account();const created=(await a.req('/teacher/activities',{name:'測試CSV',requestId:randomUUID()},owner.cookie)).json();
 const path=`/teacher/activities/${created.activityId}/results.csv`;
 expect((await a.req(path)).statusCode).toBe(401);expect((await a.req(path,undefined,other.cookie)).statusCode).toBe(404);expect((await a.req(path,undefined,owner.cookie)).statusCode).toBe(409);
 await a.db.execute([{sql:"UPDATE activity SET phase='answer' WHERE id=?",params:[created.activityId]},{sql:"UPDATE activity SET phase='results' WHERE id=?",params:[created.activityId]}],true);
 expect((await a.req(path+'?groupId=other',undefined,owner.cookie)).statusCode).toBe(400);
 const result=await a.req(path,undefined,owner.cookie);expect(result.statusCode).toBe(200);expect(result.headers['content-type']).toContain('text/csv');expect(result.headers['content-disposition']).toMatch(/^attachment;/);expect(result.body).toContain('題號');
 expect((await a.req(path,undefined,owner.cookie,'student')).statusCode).toBe(403);
 }finally{await a.close()}
});

test('batch has an explicit 64KiB body boundary while normal JSON remains 4KiB',async()=>{const {bonusApp}=await import('../fixtures/bonus/app');const a=await bonusApp();try{const host='127.0.0.1:4174',headers={host,origin:'http://'+host,cookie:a.students[0],'content-type':'application/json'};const response=await a.entries.student.inject({method:'POST',url:`/student/activities/${a.id}/batches`,headers,payload:JSON.stringify({unitId:'1',requestId:randomUUID(),answers:[{questionNo:'1（1）',answerText:'字'.repeat(24000),wager:0}]})});expect(response.statusCode).toBe(413);expect((await a.req(`/teacher/activities/${a.id}/start`,{unknown:'x'.repeat(5000)},a.owner.cookie)).statusCode).toBe(413);expect((await a.req(`/student/activities/${a.id}/batches`,{unitId:'1',requestId:randomUUID(),answers:a.answers,groupId:'other'},a.students[0],'student')).statusCode).toBe(400);const [count]=await a.db.execute([{sql:'SELECT COUNT(*) n FROM submission',mode:'get'}]);expect(count).toEqual({n:0})}finally{await a.close()}});
