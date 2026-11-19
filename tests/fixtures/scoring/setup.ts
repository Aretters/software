import {randomUUID} from 'node:crypto'
import {ClassroomDatabase} from '../../../apps/server/src/db/writer'
export async function scoringFixture(questions=4,path=':memory:'){
 const db=new ClassroomDatabase(path)
 await db.execute([
 {sql:"INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES ('t','老師','teacher','teacher','environment',1)"},
 {sql:"INSERT INTO activity(id,activity_code,owner_teacher_id,mode) VALUES ('a','123456','t','scoring-priority')"},
 {sql:"INSERT INTO activity_group VALUES ('a','A','甲','甲'),('a','B','乙','乙'),('a','C','丙','丙')"},
 ...Array.from({length:questions},(_,i)=>({sql:'INSERT INTO question(activity_id,question_no,main_no,sheet_id,target_row,target_col) VALUES (?,?,?,1,?,0)',params:['a',String(i+1),String(i+1),i]})),
 ],true)
 const op=(kind:string,body:Record<string,unknown>={})=>db.operation<any>(kind,{id:'a',...body})
 const open=(questionNo='1',time=10000)=>op('round-open',{questionNo,time,expectedRevision:0,requestId:randomUUID()})
 const close=(questionNo='1')=>op('round-close',{questionNo,time:20000,expectedRevision:1,requestId:randomUUID()})
 const submit=(group='A',wager:unknown=3,questionNo='1',time=10001)=>op('submit',{group,questionNo,answer:'測試',wager,time})
 const judge=(group='A',status='correct',expectedRevision=0,requestId=randomUUID())=>op('judge',{group,questionNo:'1',status,expectedRevision,requestId,time:21000})
 return {db,op,open,close,submit,judge}
}
