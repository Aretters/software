import type {FastifyInstance} from 'fastify';
import type {ClassroomDatabase} from '../db/writer.ts';
import type {ReceiveQueue} from '../admission/fifo.ts';
import {ownedActivity} from '../auth/activity-owner.ts';
import {getSession} from '../auth/session.ts';
import {record,uuid} from '../auth/validation.ts';
import {serverNow} from '../activity/clock.ts';
import {fail} from './prepare-routes.ts';
import {operationFailure} from './round-routes.ts';
import {throttle} from '../admission/limits.ts';
export function registerUnitRoutes(apps:{teacher:FastifyInstance;student:FastifyInstance},db:ClassroomDatabase,queue:ReceiveQueue){
 for(const action of ['open','close'] as const)apps.teacher.post<{Params:{id:string}}>(`/teacher/activities/:id/units/${action}`,async(req,reply)=>{
  const time=serverNow();
  const b=record(req.body,['unitId','requestId','expectedRevision']);if(!b||typeof b.unitId!=='string'||!/^[1-9]\d*$/.test(b.unitId)||!uuid(b.requestId)||!Number.isInteger(b.expectedRevision)||Number(b.expectedRevision)<0)return fail(req,reply,400,'INVALID_UNIT','請提供題組、版本與有效操作識別');
  const pending=queue.enqueue('teacher',async()=>{const owner=await ownedActivity(db,req,req.params.id);if(owner.status!==200)throw Error(owner.status===401?'DOMAIN:LOGIN_REQUIRED':'DOMAIN:NOT_FOUND');return db.operation(`unit-${action}`,{id:req.params.id,...b,time,actor:{teacher_id:owner.session.teacher_id,token_hash:owner.session.token_hash}})});
  if(!pending)return fail(req,reply,503,'BUSY','老師操作正在排隊，請稍後重試');try{return await pending}catch(e){return operationFailure(req,reply,e)}
 });
 const limit=throttle(2,2),activityLimit=throttle(60,60);
 apps.student.post<{Params:{id:string}}>('/student/activities/:id/batches',{bodyLimit:65536},async(req,reply)=>{
  const time=serverNow();
  const b=record(req.body,['unitId','requestId','answers']);if(!b||typeof b.unitId!=='string'||!/^[1-9]\d*$/.test(b.unitId)||!uuid(b.requestId)||!Array.isArray(b.answers)||b.answers.length<1||b.answers.length>20)return fail(req,reply,400,'INVALID_BATCH','請提供完整題組、有效操作識別及每題下注0至3分');
  if(b.answers.some(raw=>typeof (raw as {answerText?:unknown})?.answerText==='string'&&Array.from((raw as {answerText:string}).answerText.trim()).length>512))return fail(req,reply,413,'TOO_LONG','每小題答案最多512字');
  const pending=queue.enqueue('student',async()=>{const s=await getSession(db,req,'student');if(!s)throw Error('DOMAIN:JOIN_REQUIRED');if(s.activity_id!==req.params.id)throw Error('DOMAIN:FORBIDDEN');if(!limit(s.token_hash!)||!activityLimit(req.params.id))throw Error('DOMAIN:RATE_LIMIT');return db.operation('batch-submit',{id:req.params.id,...b,group:s.group_id,time,studentActor:s.token_hash})});
  if(!pending)return fail(req,reply,503,'BUSY','作答正在排隊，請稍後重試');try{return await pending}catch(e){const code=e instanceof Error?e.message.replace('DOMAIN:',''):'FAILED';const status=code==='JOIN_REQUIRED'?401:code==='FORBIDDEN'?403:code==='INVALID_BATCH'?400:code==='RATE_LIMIT'?429:409;return fail(req,reply,status,code,code==='JOIN_REQUIRED'?'請重新加入活動':code==='INVALID_BATCH'?'請填完所有小題，答案1至512字、下注整數0至3分':code==='FORBIDDEN'?'無法操作其他活動':code==='PRIORITY_WAIT'?'目前為優先作答時段，請稍候':code==='IDEMPOTENCY_CONFLICT'?'同一送出識別不可改用其他內容':code==='RATE_LIMIT'?'送出過於頻繁，請稍後重試':'題組未開放、已送出或已到期限，請查看最新狀態')}
 });
}
