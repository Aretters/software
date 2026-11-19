import type { ClassroomDatabase } from '../db/writer.ts'

export async function acceptSubmission(
  db: ClassroomDatabase, id: string, group: string, question: string, answer: string, time: number,
) {
  const [activity, exists, inserted] = await db.execute<[
    { phase: string } | undefined, object | undefined, { changes: number }, unknown
  ]>([
    { sql: 'SELECT phase FROM activity WHERE id = ?', params: [id], mode: 'get' },
    { sql: 'SELECT 1 FROM question WHERE activity_id = ? AND question_no = ?', params: [id, question], mode: 'get' },
    {
      sql: `INSERT INTO submission(activity_id, group_id, question_no, answer_text, received_at, receipt_seq)
        SELECT a.id, ?, q.question_no, ?, ?, a.next_receipt_seq FROM activity a
        JOIN question q ON q.activity_id = a.id
        WHERE a.id = ? AND a.phase = 'answer' AND q.question_no = ?
        ON CONFLICT(activity_id, group_id, question_no) DO NOTHING`,
      params: [group, answer, time, id, question],
    },
    {
      sql: 'UPDATE activity SET next_receipt_seq = next_receipt_seq + 1, revision = revision + 1 WHERE id = ? AND changes() = 1',
      params: [id],
    },
  ], true)
  if (activity?.phase !== 'answer') return 'wrong-phase'
  if (!exists) return 'invalid-question'
  return inserted.changes ? 'accepted' : 'duplicate'
}

export async function openActivity(db: ClassroomDatabase, id: string) {
  const [result] = await db.execute<[{ changes: number }]>([{
    sql: `UPDATE activity SET phase = 'answer', opened_at = ?, revision = revision + 1
      WHERE id = ? AND phase = 'prepare' AND EXISTS (SELECT 1 FROM question WHERE activity_id = ?)`,
    params: [Date.now(), id, id],
  }], true)
  return result.changes === 1
}
