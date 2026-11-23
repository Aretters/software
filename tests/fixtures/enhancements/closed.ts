import { createHash } from 'node:crypto'
import { enhancementFixture, imageCase } from './scenarios'
import { applyMigrations } from '../../../apps/server/src/db/migrations'

export function closedClassroom(live=false) {
  const fixture = enhancementFixture(), db = fixture.db
  applyMigrations(db)
  db.prepare("INSERT INTO activity_rules(activity_id,public_scores_enabled) VALUES ('fixture',1)").run()
  if(live){db.prepare("UPDATE activity_rules SET live_sheet_enabled=1 WHERE activity_id='fixture'").run();db.prepare("UPDATE activity SET spreadsheet_id='fixture-sheet',sheet_id=0,sheet_title='測試' WHERE id='fixture'").run()}
  db.prepare("INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal,status,revision) VALUES ('fixture','1','group','1',0,'closed',2)").run()
  for (const [ordinal, questionNo] of ['1（1）', '1（2）'].entries()) {
    db.prepare("INSERT INTO unit_membership VALUES ('fixture','1',?,?)").run(questionNo, ordinal)
    db.prepare("INSERT INTO question_round(activity_id,question_no,ordinal,status,revision,unit_id) VALUES ('fixture',?,?,'closed',2,'1')").run(questionNo, ordinal)
  }
  db.prepare("INSERT INTO published_unit_state VALUES ('fixture','1',1,1)").run()
  for (const [index, row] of imageCase.entries()) {
    db.prepare("INSERT INTO submission VALUES ('fixture',?,'1（1）',?,1,?,?)").run(row.groupId, `答案${row.groupId}`, index + 1, row.wager)
    db.prepare("INSERT INTO judgment(activity_id,group_id,question_no) VALUES ('fixture',?,'1（1）')").run(row.groupId)
    db.prepare("INSERT INTO score_component_state(activity_id,group_id,question_no) VALUES ('fixture',?,'1（1）')").run(row.groupId)
  }
  db.prepare("UPDATE activity SET phase='answer' WHERE id='fixture'").run()
  const tokenHash = createHash('sha256').update('closed-teacher-test').digest('hex')
  db.prepare("INSERT INTO session(token_hash,role,expires_at,teacher_id) VALUES (?,'teacher',?,'owner')").run(tokenHash, 4_000_000_000_000)
  return { ...fixture, actor: { teacher_id: 'owner', token_hash: tokenHash } }
}
