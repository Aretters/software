import {test,expect} from 'vitest';
import Database from 'better-sqlite3';
import {mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bonusBaseline} from '../fixtures/bonus/scenarios';
import {applyMigrations} from '../../apps/server/src/db/migrations';
test('004 preserves owner, history and ledger and initializes persistent submission versions',()=>{
 const db=bonusBaseline();try{
 const before=db.prepare('SELECT * FROM submission ORDER BY receipt_seq').all();
 applyMigrations(db);applyMigrations(db);
 expect(db.prepare("SELECT mode,owner_teacher_id,bonus_profile,result_revision FROM activity").get()).toEqual({mode:'scoring-priority',owner_teacher_id:'t',bonus_profile:'base',result_revision:0});
 expect(db.prepare('SELECT * FROM submission ORDER BY receipt_seq').all()).toEqual(before);
 expect(db.prepare('SELECT SUM(delta) n FROM score_entry').get()).toEqual({n:3});
 expect(db.prepare('SELECT submission_revision n FROM question_submission_version ORDER BY question_no').all()).toEqual([{n:2},{n:0},{n:0}]);
 expect(()=>db.prepare('UPDATE question_submission_version SET submission_revision=-1').run()).toThrow();
 db.prepare("UPDATE schema_migration SET checksum='bad' WHERE id='004-remaining-bonus'").run();expect(()=>applyMigrations(db)).toThrow(/版本不符/);
 }finally{db.close()}
});
test('old and extended open constraints are independent, with cross-unit protection',()=>{
 const db=bonusBaseline();try{
 applyMigrations(db);
 db.exec("UPDATE question_round SET status='open' WHERE question_no='1（1）'");
 expect(()=>db.exec("UPDATE question_round SET status='open' WHERE question_no='1（2）'")).toThrow();
 db.exec("UPDATE question_round SET status='closed' WHERE question_no='1（1）'; UPDATE activity SET bonus_profile='extended'; INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES ('a','u','group','1',0),('a','v','single','2',1); UPDATE question_round SET unit_id='u' WHERE question_no IN ('1（1）','1（2）'); UPDATE question_round SET unit_id='v' WHERE question_no='2'; UPDATE question_unit SET status='open' WHERE id='u'; UPDATE question_round SET status='open' WHERE unit_id='u';");
 expect(db.prepare("SELECT COUNT(*) n FROM question_round WHERE status='open'").get()).toEqual({n:2});
 expect(()=>db.exec("UPDATE question_unit SET status='open' WHERE id='v'")).toThrow();
 expect(()=>db.exec("UPDATE question_round SET status='open' WHERE unit_id='v'")).toThrow();
 }finally{db.close()}
});
test('004 migration backs up consistently and subsequent DDL failure rolls back',()=>{
 const folder=mkdtempSync(join(tmpdir(),'bonus-migration-'));let db=bonusBaseline(join(folder,'test.sqlite'));
 try{applyMigrations(db);db.close();db=new Database(join(folder,'test.sqlite'));db.pragma('foreign_keys=ON');applyMigrations(db);
 const backups=readdirSync(folder).filter(n=>n.includes('.before-bonus-'));expect(backups).toHaveLength(1);
 const backup=new Database(join(folder,backups[0]),{readonly:true});try{expect(backup.prepare('SELECT COUNT(*) n FROM submission').get()).toEqual({n:2});expect(backup.prepare("SELECT 1 FROM schema_migration WHERE id='004-remaining-bonus'").get()).toBeUndefined()}finally{backup.close()}
 expect(()=>applyMigrations(db,[{id:'005-failure-fixture',sql:'CREATE TABLE rolled_back_bonus(x); INVALID SQL;'}])).toThrow();
 expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name='rolled_back_bonus'").get()).toBeUndefined();
 }finally{db.close();rmSync(folder,{recursive:true,force:true})}
});
