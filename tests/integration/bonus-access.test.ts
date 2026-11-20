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
