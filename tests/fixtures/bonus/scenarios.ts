import Database from 'better-sqlite3';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
export function bonusBaseline(path = ':memory:') {
 const db = new Database(path); db.pragma('foreign_keys = ON');
 db.exec('CREATE TABLE schema_migration(id TEXT PRIMARY KEY,checksum TEXT NOT NULL,applied_at INTEGER NOT NULL)');
 for (const id of ['001-core','002-scoring-priority','003-teacher-onboarding']) {
  const sql=readFileSync(new URL(`../../../apps/server/db/${id}.sql`,import.meta.url),'utf8');
  db.exec(sql);db.prepare('INSERT INTO schema_migration VALUES (?,?,1)').run(id,createHash('sha256').update(sql).digest('hex'));
 }
 db.exec(`INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES ('t','測試老師','fixture','fixture','environment',1);
 INSERT INTO activity(id,activity_code,mode,owner_teacher_id) VALUES ('a','123456','scoring-priority','t');
 INSERT INTO activity_group VALUES ('a','g1','第一組','第一組'),('a','g2','第二組','第二組'),('a','g3','第三組','第三組');
 INSERT INTO question VALUES ('a','1（1）','1','1',0,1,1,NULL),('a','1（2）','1','2',0,2,1,NULL),('a','2','2',NULL,0,3,1,NULL);
 UPDATE activity SET phase='answer',opened_at=100 WHERE id='a';
 INSERT INTO question_round(activity_id,question_no,ordinal,status,opened_at,closed_at) VALUES ('a','1（1）',0,'closed',100,300),('a','1（2）',1,'closed',400,500),('a','2',2,'pending',NULL,NULL);
 INSERT INTO submission VALUES ('a','g1','1（1）','=SUM(1,2)',200,1,0),('a','g2','1（1）','測試答案',201,2,3);
 INSERT INTO judgment VALUES ('a','g1','1（1）','incorrect',1),('a','g2','1（1）','correct',1);
 INSERT INTO score_entry VALUES ('a','g1','1（1）',1,0,301,'old-1'),('a','g2','1（1）',1,3,302,'old-2');
 UPDATE activity SET next_receipt_seq=3 WHERE id='a';`);
 return db;
}
export const bonusCases={wagers:[0,1,2,3],invalidWagers:[-1,4,0.5,'1',null],timerBoundaries:[0,1,3600,3601],csv:['中文','a,b','"引號"','換\n行','=SUM(1,2)'],deadline:1000};
