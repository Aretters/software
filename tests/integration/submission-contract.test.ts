import { expect, test } from 'vitest'
import { ClassroomDatabase } from '../../apps/server/src/db/writer'
import { ReceiveQueue } from '../../apps/server/src/admission/fifo'
import { acceptSubmission } from '../../apps/server/src/activity/receive'

test('reserves teacher capacity and maintains arrival order', async () => {
  const queue = new ReceiveQueue(2, 1)
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const order: string[] = []
  const first = queue.enqueue('student', async () => { await gate; order.push('one') })
  const second = queue.enqueue('student', async () => { order.push('two') })
  expect(queue.enqueue('student', async () => {})).toBeUndefined()
  const end = queue.enqueue('teacher', async () => { order.push('end') })
  expect(queue.enqueue('teacher', async () => {})).toBeUndefined()
  release()
  await Promise.all([first, second, end])
  expect(order).toEqual(['one', 'two', 'end'])
})

test('rejects submissions before opening, accepts independent subquestions and preserves order after duplicate', async () => {
  const db = new ClassroomDatabase(':memory:')
  try {
    await db.execute([{sql:"INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES ('test-teacher','測試老師','test_teacher','test_teacher','environment',1)"}])
    await db.execute([
      { sql: "INSERT INTO activity(id, activity_code,owner_teacher_id) VALUES ('a', '000001','test-teacher')" },
      { sql: "INSERT INTO activity_group VALUES ('a', 'g', '甲', '甲')" },
      { sql: "INSERT INTO question VALUES ('a','1（1）','1','1',1,0,0,NULL), ('a','1（2）','1','2',1,1,0,NULL)" },
    ], true)
    const send = (id: string) => acceptSubmission(db, 'a', 'g', id, '甲', 1)
    expect(await send('1（1）')).toBe('wrong-phase')
    await db.execute([{ sql: "UPDATE activity SET phase = 'answer' WHERE id = 'a'" }])
    expect(await send('1')).toBe('invalid-question')
    expect(await send('1（1）')).toBe('accepted')
    expect(await send('1（1）')).toBe('duplicate')
    expect(await send('1（2）')).toBe('accepted')
    const [rows] = await db.execute([{ sql: 'SELECT receipt_seq FROM submission ORDER BY receipt_seq', mode: 'all' }])
    expect(rows).toEqual([{ receipt_seq: 1 }, { receipt_seq: 2 }])
  } finally { await db.close() }
})
