import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import { test, expect } from 'vitest'
import Database from 'better-sqlite3'
import { legacyDatabase } from '../fixtures/teacher-onboarding/legacy-db'
import { applyMigrations } from '../../apps/server/src/db/migrations'

test('legacy upgrade retains answers and students, invalidates teachers, and is repeatable', () => {
  const db=legacyDatabase(':memory:')
  try {
    applyMigrations(db); applyMigrations(db)
    expect(db.prepare("SELECT name,owner_teacher_id,activity_code FROM activity WHERE id='old'").get()).toEqual({name:'未命名活動',owner_teacher_id:null,activity_code:'123456'})
    expect(db.prepare('SELECT answer_text FROM submission').get()).toEqual({answer_text:'保留答案'})
    expect(db.prepare('SELECT role FROM session').all()).toEqual([{role:'student'}])
    expect(db.prepare('SELECT target_row,target_col FROM question').get()).toEqual({target_row:5,target_col:7})
    db.prepare("UPDATE schema_migration SET checksum='bad'").run()
    expect(()=>applyMigrations(db)).toThrow()
  } finally {db.close()}
})
test('fresh migration and transactional failure, late independent migration', () => {
 const db=new Database(':memory:')
 try {
  applyMigrations(db)
  expect(db.prepare('SELECT COUNT(*) AS n FROM teacher').get()).toEqual({n:0})
  expect(()=>applyMigrations(db,[{id:'extra',sql:'CREATE TABLE rolled_back(x); INVALID SQL;'}])).toThrow()
  expect(db.prepare("SELECT name FROM sqlite_master WHERE name='rolled_back'").get()).toBeUndefined()
  applyMigrations(db,[{id:'002-late',sql:'CREATE TABLE late_feature(x);'}])
  expect(db.prepare("SELECT name FROM sqlite_master WHERE name='late_feature'").get()).toBeDefined()
 } finally {db.close()}
})

test('file upgrade creates an SQLite-consistent backup before modifying legacy data',()=>{
 const folder=mkdtempSync(join(tmpdir(),'onboarding-backup-')),path=join(folder,'legacy.sqlite')
 const db=legacyDatabase(path)
 try{
  applyMigrations(db)
  const backups=readdirSync(folder).filter(f=>f.includes('.before-onboarding-'))
  expect(backups).toHaveLength(1)
  const backup=new Database(join(folder,backups[0]),{readonly:true})
  try{expect(backup.prepare('SELECT answer_text FROM submission').get()).toEqual({answer_text:'保留答案'})}finally{backup.close()}
 }finally{db.close();rmSync(folder,{recursive:true,force:true})}
})
