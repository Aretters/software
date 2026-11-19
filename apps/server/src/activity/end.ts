import type { ClassroomDatabase } from '../db/writer.ts'

export async function closeActivity(db: ClassroomDatabase, id: string) {
  const [result] = await db.execute<[{ changes: number }]>([{
    sql: `UPDATE activity SET phase = 'results', closed_at = ?, end_seq = next_receipt_seq - 1, revision = revision + 1
      WHERE id = ? AND phase = 'answer'`,
    params: [Date.now(), id],
  }], true)
  return result.changes === 1
}
