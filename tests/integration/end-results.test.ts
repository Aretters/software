import { expect, test } from 'vitest'
import { ClassroomDatabase } from '../../apps/server/src/db/writer'
import { ReceiveQueue } from '../../apps/server/src/admission/fifo'
import { closeActivity } from '../../apps/server/src/activity/end'
import { acceptSubmission } from '../../apps/server/src/activity/receive'
import { activityView } from '../../apps/server/src/activity/views'

test('close keeps earlier queue entries, refuses late answers, and publishes identical results', async () => {
  const db = new ClassroomDatabase(':memory:')
  const queue = new ReceiveQueue(2, 1)
  try {
    await db.execute([{sql:"INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES ('test-teacher','測試老師','test_teacher','test_teacher','environment',1)"}])
    await db.execute([
      { sql: "INSERT INTO activity(id,activity_code,owner_teacher_id) VALUES ('a','123456','test-teacher')" },
      { sql: "INSERT INTO activity_group VALUES ('a','g1','甲','甲'),('a','g2','乙','乙')" },
      { sql: "INSERT INTO question VALUES ('a','1','1',NULL,1,0,0,NULL),('a','2','2',NULL,1,1,0,NULL)" },
      { sql: "UPDATE activity SET phase = 'answer' WHERE id = 'a'" },
    ], true)
    const first = queue.enqueue('student', () => acceptSubmission(db, 'a', 'g2', '1', '先', 1))
    const second = queue.enqueue('student', () => acceptSubmission(db, 'a', 'g1', '1', '後', 1))
    const close = queue.enqueue('teacher', () => closeActivity(db, 'a'))
    expect(await first).toBe('accepted')
    expect(await second).toBe('accepted')
    expect(await close).toBe(true)
    expect(await acceptSubmission(db, 'a', 'g1', '2', '太晚', 2)).toBe('wrong-phase')
    expect(await closeActivity(db, 'a')).toBe(false)
    const teacher = await activityView(db, 'a', { role: 'teacher', activity_id: null, group_id: null, teacher_id:'test-teacher' })
    const student = await activityView(db, 'a', { role: 'student', activity_id: 'a', group_id: 'g1' })
    expect(teacher?.results).toEqual(student?.results)
    expect(student?.results).toEqual([
      { questionNo: '1', groupName: '乙', answerText: '先' },
      { questionNo: '2', groupName: null, answerText: null },
    ])
  } finally { await db.close() }
})
