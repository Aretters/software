import type { TeacherSheetsClients } from './teacher-clients.ts'
import type { SheetsAuth } from './web-oauth.ts'
import { ownedActivity } from '../auth/activity-owner.ts'
import { createHash, randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { getSession } from '../auth/session.ts'
import type { ClassroomDatabase } from '../db/writer.ts'
import { fail } from '../http/prepare-routes.ts'
import { SheetsRequestError, type GoogleSheets } from './client.ts'
import { exportAnswers, type ExportQuestion, type ExportSource } from './export.ts'
import { cellAddress } from './import.ts'

type TargetRow = { row: number; col: number; baseline: string | null; answer: string | null }

export function registerExportRoute(teacher: FastifyInstance, db: ClassroomDatabase, sheets: GoogleSheets, clients?: TeacherSheetsClients<SheetsAuth>) {
  const active = new Set<string>()
  teacher.post<{ Params: { id: string } }>('/teacher/activities/:id/export', async (request, reply) => {
    if (!await getSession(db, request, 'teacher')) {
      return fail(request, reply, 401, 'LOGIN_REQUIRED', '請先登入老師帳號')
    }
    const owner=await ownedActivity(db,request,request.params.id)
    if(owner.status!==200)return fail(request,reply,owner.status,'ACTIVITY_ACCESS','找不到這場活動')
    const { id } = request.params
    if (active.has(id)) return fail(request, reply, 409, 'EXPORT_PENDING', '這個活動正在寫回，請稍候')
    active.add(id)
    const attempt = randomUUID()
    let recorded = false
    try {
      const [activity, rows] = await db.execute<[Omit<ExportSource, 'questions'> | undefined, TargetRow[]]>([
        {
          sql: `SELECT spreadsheet_id AS spreadsheetId, sheet_title AS sheetTitle, sheet_id AS sheetId,
            import_fingerprint AS fingerprint FROM activity WHERE id = ? AND phase = 'results'`,
          params: [id], mode: 'get',
        },
        {
          sql: `SELECT target_row AS row, target_col AS col, baseline_cell AS baseline,
            (SELECT answer_text FROM submission s WHERE s.activity_id = q.activity_id AND s.question_no = q.question_no
              ORDER BY receipt_seq LIMIT 1) AS answer FROM question q WHERE activity_id = ?
            ORDER BY target_row, target_col`,
          params: [id], mode: 'all',
        },
      ])
      if (!activity?.spreadsheetId || !rows.length) {
        return fail(request, reply, 409, 'WRONG_PHASE', '只能在活動結束後寫回已匯入的學習單')
      }
      const questions: ExportQuestion[] = rows.map(({ row, col, baseline, answer }) => ({
        cell: cellAddress(row, col), baseline: baseline === null ? null : JSON.parse(baseline), answer,
      }))
      const digest = createHash('sha256').update(JSON.stringify(questions)).digest('hex')
      const [prior] = await db.execute<[{ status: string } | undefined, unknown]>([
        {
          sql: `SELECT status FROM export_attempt WHERE activity_id = ? AND target_plan_digest = ?
            AND status IN ('pending','success','unknown') ORDER BY attempted_at DESC LIMIT 1`,
          params: [id, digest], mode: 'get',
        },
        {
          sql: "INSERT INTO export_attempt VALUES (?, ?, ?, ?, 'pending')",
          params: [attempt, id, digest, Date.now()],
        },
      ], true)
      recorded = true
      const selected=clients?.forTeacher(owner.session!.teacher_id!).sheets??sheets
      const guarded={
        read:async(...args:Parameters<GoogleSheets['read']>)=>{
          if((await ownedActivity(db,request,id)).status!==200)throw new Error('老師會話已變更')
          return selected.read(...args)
        },
        write:async(...args:Parameters<GoogleSheets['write']>)=>{
          if((await ownedActivity(db,request,id)).status!==200)throw new Error('老師會話已變更')
          return selected.write(...args)
        },
      } as GoogleSheets
      const status = await exportAnswers(guarded, { ...activity, questions }, Boolean(prior))
      await db.execute([{ sql: 'UPDATE export_attempt SET status = ? WHERE id = ?', params: [status, attempt] }])
      return { status }
    } catch (error) {
      if (recorded) await db.execute([{ sql: "UPDATE export_attempt SET status = 'failed' WHERE id = ?", params: [attempt] }])
      if (error instanceof SheetsRequestError) return fail(request, reply, error.status, 'EXPORT_FAILED', error.message)
      return fail(request, reply, 500, 'EXPORT_FAILED', '無法驗證寫回，請查核原表')
    } finally {
      active.delete(id)
    }
  })
}
