import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
export function legacyDatabase(path: string) {
  const db = new Database(path)
  db.pragma('foreign_keys = ON')
  db.exec(readFileSync(new URL('../../../apps/server/db/001-core.sql', import.meta.url), 'utf8'))
  db.exec(`INSERT INTO activity(id,activity_code) VALUES ('old','123456');
    INSERT INTO activity(id,activity_code) VALUES ('prep','123457'),('done','123458');
    UPDATE activity SET phase='answer' WHERE id='done';
    UPDATE activity SET phase='results' WHERE id='done';
    INSERT INTO activity_group VALUES ('old','g','甲組','甲組');
    INSERT INTO question VALUES ('old','1',1,NULL,1,5,7,NULL);
    INSERT INTO session VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','teacher',9999999999999,NULL,NULL);
    INSERT INTO session VALUES ('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb','student',9999999999999,'old','g');
    UPDATE activity SET phase='answer' WHERE id='old';
    INSERT INTO submission VALUES ('old','g','1','保留答案',1,1);`)
  return db
}
