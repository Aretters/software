import type { Session } from '../auth/session.ts'
import type { ClassroomDatabase } from '../db/writer.ts'

export async function activityView(db: ClassroomDatabase, id: string, session: Session) {
  const teacher = session.role === 'teacher'
  if(teacher){
    const [owner]=await db.execute([{sql:'SELECT id FROM activity WHERE id=? AND owner_teacher_id=?',params:[id,session.teacher_id??null],mode:'get'}])
    if(!owner)return undefined
  }
  const [active, questions, groups, submissions, results] = await db.execute<[
    { name: string; phase: string; activityCode: string } | undefined, { questionNo: string }[],
    { id: string; name: string }[],
    { groupId: string; questionNo: string; answerText: string; receivedAt: number }[],
    { questionNo: string; groupName: string | null; answerText: string | null }[]
  ]>([
    { sql: 'SELECT name, phase, activity_code AS activityCode FROM activity WHERE id = ?', params: [id], mode: 'get' },
    { sql: 'SELECT question_no AS questionNo FROM question WHERE activity_id = ? ORDER BY target_row, target_col', params: [id], mode: 'all' },
    {
      sql: 'SELECT id, display_name AS name FROM activity_group WHERE activity_id = ? AND (? OR id = ?) ORDER BY display_name',
      params: [id, Number(teacher), session.group_id], mode: 'all',
    },
    {
      sql: `SELECT group_id AS groupId, question_no AS questionNo, answer_text AS answerText, received_at AS receivedAt
        FROM submission WHERE activity_id = ? AND (? OR group_id = ?) ORDER BY receipt_seq`,
      params: [id, Number(teacher), session.group_id], mode: 'all',
    },
    {
      sql: `SELECT q.question_no AS questionNo, g.display_name AS groupName, s.answer_text AS answerText
        FROM question q JOIN activity a ON a.id = q.activity_id AND a.phase = 'results'
        LEFT JOIN submission s ON s.activity_id = q.activity_id AND s.receipt_seq = (
          SELECT MIN(receipt_seq) FROM submission WHERE activity_id = q.activity_id AND question_no = q.question_no)
        LEFT JOIN activity_group g ON g.activity_id = q.activity_id AND g.id = s.group_id
        WHERE q.activity_id = ? ORDER BY q.target_row, q.target_col`,
      params: [id], mode: 'all',
    },
  ])
  if (!active) return undefined
  const base = { phase: active.phase, questions: questions.map((question) => question.questionNo) }
  const result = active.phase === 'results' ? { results } : {}
  if (teacher) return {
    ...base, ...result, name: active.name, activityCode: active.activityCode,
    groups: groups.map((group) => ({ ...group, submissions: submissions.filter((answer) => answer.groupId === group.id) })),
  }
  return {
    ...base, ...result, groupName: groups[0]?.name,
    submissions: submissions.map(({ questionNo, answerText }) => ({ questionNo, answerText })),
  }
}
