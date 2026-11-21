import { expect, test } from 'vitest'
import { enhancementFixture } from '../fixtures/enhancements/scenarios'
import { applyMigrations } from '../../apps/server/src/db/migrations'
import { classroomRules } from '../../apps/server/src/activity/rules'
import { publishedScores } from '../../apps/server/src/activity/teaching-snapshot'

test('extended alone never opts old activities into 006; unpublished private scores cannot leak', () => {
  const f = enhancementFixture()
  try {
    applyMigrations(f.db)
    expect(classroomRules(f.db, 'fixture')).toBeUndefined()
    f.db.prepare("INSERT INTO activity_rules(activity_id) VALUES ('fixture')").run()
    f.db.prepare("INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES ('fixture','1','group','1',0)").run()
    f.db.prepare("INSERT INTO unit_membership VALUES ('fixture','1','1（1）',0)").run()
    f.db.prepare("INSERT INTO submission VALUES ('fixture','A','1（1）','隱藏的答案',1,1,3)").run()
    f.db.prepare("INSERT INTO score_component_state(activity_id,group_id,question_no,wager_score,speed_score) VALUES ('fixture','A','1（1）',3,4)").run()
    const before = publishedScores(f.db, 'fixture')
    expect(before.rows.every(row => row.totalScore === 0)).toBe(true)
    expect(before.publicVersion).toBe(0)
    expect(JSON.stringify(before)).not.toMatch(/隱藏的答案|groupId|resultRevision|submissionRevision|completed/)
    f.db.prepare("INSERT INTO published_unit_state VALUES ('fixture','1',1,1)").run()
    const after = publishedScores(f.db, 'fixture')
    expect(after.rows[0]).toEqual({ groupName: 'A', wagerScore: 3, speedScore: 4, totalScore: 7, rank: 1 })
    expect(after.rows.slice(1).map(row => row.rank)).toEqual([2, 2, 2, 2])
    expect(Object.keys(after.rows[0]).sort()).toEqual(['groupName', 'rank', 'speedScore', 'totalScore', 'wagerScore'])
  } finally { f.close() }
})
