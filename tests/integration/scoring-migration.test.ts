import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {test,expect} from 'vitest'
import {legacyDatabase} from '../fixtures/scoring/legacy'
import {applyMigrations} from '../../apps/server/src/db/migrations'
test('scoring migration retains legacy answers with no invented wagers or scores and is repeatable',()=>{
 const db=legacyDatabase(':memory:')
 try{
  applyMigrations(db);applyMigrations(db)
  expect(db.prepare("SELECT mode FROM activity WHERE id='old'").get()).toEqual({mode:'legacy'})
  expect(db.prepare('SELECT answer_text,wager FROM submission').get()).toEqual({answer_text:'保留答案',wager:null})
  expect(db.prepare('SELECT COUNT(*) n FROM score_entry').get()).toEqual({n:0})
  expect(db.prepare('SELECT total_score FROM group_score').get()).toEqual({total_score:0})
 }finally{db.close()}
})

test('installing scoring after already released onboarding does not rerun onboarding or lose owner identity',()=>{
 const db=legacyDatabase(':memory:')
 try{
  const original=(id:string)=>readFileSync(new URL(`../../apps/server/db/${id}.sql`,import.meta.url),'utf8')
  db.exec(original('003-teacher-onboarding'))
  db.exec('CREATE TABLE schema_migration(id TEXT PRIMARY KEY,checksum TEXT NOT NULL,applied_at INTEGER NOT NULL)')
  for(const id of ['001-core','003-teacher-onboarding'])db.prepare('INSERT INTO schema_migration VALUES (?,?,1)').run(id,createHash('sha256').update(original(id)).digest('hex'))
  db.exec("INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES ('t','老師','teacher','teacher','environment',1); UPDATE activity SET owner_teacher_id='t';")
  applyMigrations(db);applyMigrations(db)
  expect(db.prepare("SELECT owner_teacher_id,mode FROM activity WHERE id='old'").get()).toEqual({owner_teacher_id:'t',mode:'legacy'})
  expect(db.prepare('SELECT COUNT(*) n FROM teacher').get()).toEqual({n:1})
  expect(db.prepare('SELECT answer_text,wager FROM submission').get()).toEqual({answer_text:'保留答案',wager:null})
  expect(()=>applyMigrations(db,[{id:'004-broken',sql:'CREATE TABLE must_rollback(x); INVALID SQL;'}])).toThrow()
  expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name='must_rollback'").get()).toBeUndefined()
 }finally{db.close()}
})
