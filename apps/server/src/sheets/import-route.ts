import { timingSafeEqual } from 'node:crypto'
import { operationIntentSigner } from '../config/teaching.ts'
import type { TeacherSheetsClients } from './teacher-clients.ts'
import { ownedActivity } from '../auth/activity-owner.ts'
import type { FastifyInstance } from 'fastify'
import { getSession } from '../auth/session.ts'
import type { ClassroomDatabase } from '../db/writer.ts'
import { fail } from '../http/prepare-routes.ts'
import { GoogleSheets, SheetsRequestError } from './client.ts'
import { parseGuidedNotes, readQuestionText } from './import.ts'
import type { DesktopSheetsOAuth } from './oauth.ts'
import { OAuthGrantError, type SheetsAuth, type WebOAuthFlow } from './web-oauth.ts'
import { assertSheetShared, type ServiceAccountAuth } from './service-account.ts'

export function registerImportRoutes(
  teacher: FastifyInstance, db: ClassroomDatabase, oauth: DesktopSheetsOAuth,
  sheets: GoogleSheets, credentialPath: string, clients?: TeacherSheetsClients<SheetsAuth>,
  web?: { flow: WebOAuthFlow | undefined }, service?: ServiceAccountAuth,
) {
  // Whether the cloud server writes with its service account (OpenSpec parity); the email is what teachers share private copies with.
  teacher.get('/teacher/google/status', async (request, reply) => {
    if(!(await getSession(db,request,'teacher'))?.teacher_id)return fail(request,reply,401,'LOGIN_REQUIRED','請先登入')
    return service?{serviceAccount:true,email:service.email}:{serviceAccount:false,email:null}
  })
  teacher.post('/teacher/google/authorize', async (request, reply) => {
    const session=await getSession(db,request,'teacher')
    if(!session?.teacher_id)return fail(request,reply,401,'LOGIN_REQUIRED','請先登入')
    if (service) return { authorized: true, serviceAccount: true }
    if (web) {
      // 雲端模式：回傳 Google 授權網址，由瀏覽器前往；權杖於 /oauth/google/callback 寫入。
      if (!web.flow) return fail(request, reply, 503, 'GOOGLE_NOT_CONFIGURED', '伺服器尚未設定 Google OAuth 用戶端，請聯絡部署管理者')
      try {
        const returnTo = (request.body as { returnTo?: unknown } | undefined)?.returnTo
        return { authorized: false, authorizeUrl: web.flow.begin(session.teacher_id, returnTo).toString() }
      } catch (error) {
        return fail(request, reply, 429, 'RATE_LIMIT', error instanceof OAuthGrantError ? error.message : '請稍後再試')
      }
    }
    const selected=(clients?.forTeacher(session.teacher_id).oauth as DesktopSheetsOAuth | undefined)??oauth
    try { await selected.authorizeFromFile(credentialPath,undefined,async()=>{
      const current=await getSession(db,request,'teacher')
      return current?.teacher_id===session.teacher_id && current?.token_hash===session.token_hash
    }) }
    catch (error) {
      return fail(request, reply, 400, 'GOOGLE_AUTH_FAILED', error instanceof Error ? error.message : 'Google 授權失敗')
    }
    return { authorized: true }
  })

  teacher.post<{ Params: { id: string } }>('/teacher/activities/:id/import', async (request, reply) => {
    if (!await getSession(db, request, 'teacher')) return fail(request, reply, 401, 'LOGIN_REQUIRED', '請先登入')
    const owner=await ownedActivity(db,request,request.params.id)
    if(owner.status!==200)return fail(request,reply,owner.status,'ACTIVITY_ACCESS','找不到這場活動')
    const { id } = request.params
    const { spreadsheetId, sheetName, expectedCount, preview, replace, mode, previewToken } = (request.body ?? {}) as Record<string, unknown>
    // preview (OpenSpec parity): read and check the layout, list numbers / count / cells, save nothing; the count may be omitted.
    const previewing = preview === true
    const withText=mode==='question-text'
    if((mode!==undefined && !withText && mode!=='mapping-only') || !withText && previewToken!==undefined)
      return fail(request,reply,400,'INVALID_IMPORT_MODE','匯入模式無效，請重新預覽')
    if(withText && !previewing && (typeof previewToken!=='string'||!/^[a-f0-9]{64}$/.test(previewToken)))
      return fail(request,reply,409,'PREVIEW_REQUIRED','請先預覽題文與答案格，再確認匯入')

    if (typeof spreadsheetId !== 'string' || typeof sheetName !== 'string' || !sheetName.trim() || (preview !== undefined && typeof preview !== 'boolean') ||
        (replace !== undefined && typeof replace !== 'boolean') ||
        sheetName.length > 100 || !(previewing && expectedCount === undefined) && (typeof expectedCount !== 'number' || !Number.isInteger(expectedCount) ||
        expectedCount < 1 || expectedCount > 100)) {
      return fail(request, reply, 400, 'INVALID_IMPORT', '請填寫試算表 ID、工作表名稱與有效題數')
    }
    const [activity] = await db.execute<[{ phase: string; revision: number; bonus_profile:string; course_code:string|null; rules_edition:number|null } | undefined]>([{
      sql: 'SELECT a.phase, a.revision, a.bonus_profile, c.code AS course_code,r.rules_edition FROM activity a LEFT JOIN course c ON c.id = a.course_id LEFT JOIN activity_rules r ON r.activity_id=a.id WHERE a.id = ?', params: [id], mode: 'get',
    }])
    if (!activity || activity.phase !== 'prepare') {
      return fail(request, reply, 409, 'WRONG_PHASE', '只能在活動準備階段匯入')
    }
    if(withText&&activity.rules_edition!==2)return fail(request,reply,400,'INVALID_IMPORT_MODE','題文匯入只支援新教室規則第 2 版')
    // Saved questions (text, options, answers) are replaced by the worksheet only after the teacher confirms it.
    const [saved] = await db.execute<[{ n: number }]>([{ sql: 'SELECT COUNT(*) AS n FROM question_definition WHERE activity_id = ?', params: [id], mode: 'get' }])
    if (!withText && !previewing && saved.n > 0 && replace !== true) {
      return fail(request, reply, 409, 'QUESTIONS_EXIST', `這場活動已有 ${saved.n} 題題目；匯入會以學習單取代全部題目、題文與參考答案`)
    }
    let prepared
    let grid
    try {
      const selected=clients?.forTeacher(owner.session!.teacher_id!).sheets??sheets
      if (service) await assertSheetShared(service, selected, spreadsheetId, activity.course_code)
      grid = await selected.read(spreadsheetId, sheetName.trim())
      prepared = parseGuidedNotes(grid, previewing && expectedCount === undefined ? null : expectedCount as number)
      if(activity.bonus_profile==='extended'){
        const counts=new Map<string,number>();for(const q of prepared.questions)counts.set(q.mainNo,(counts.get(q.mainNo)??0)+1)
        if([...counts.values()].some(n=>n>20))throw new Error('每個題組最多20個小題，請調整講義後重新匯入')
      }
    } catch (error) {
      const status = error instanceof SheetsRequestError ? error.status : 400
      const message = error instanceof Error ? error.message : '無法匯入試算表'
      return fail(request, reply, status, 'IMPORT_FAILED', message)
    }
    const texts=withText?readQuestionText(grid,prepared.questions):[]
    let token:string|undefined
    if(withText){
      try{
        token=operationIntentSigner()(JSON.stringify(['sheet-question-text-v1',id,owner.session!.teacher_id,activity.revision,
          spreadsheetId,sheetName.trim(),prepared.fingerprint,texts]))
      }catch{return fail(request,reply,503,'CONFIG_REQUIRED','題文匯入尚未設定，請聯絡管理員')}
      if(!previewing&&!timingSafeEqual(Buffer.from(token,'hex'),Buffer.from(previewToken as string,'hex')))
        return fail(request,reply,409,'PREVIEW_CHANGED','題文、答案格或活動已變更，請重新預覽')
      if(!previewing&&saved.n>0&&replace!==true)
        return fail(request,reply,409,'QUESTIONS_EXIST','取代會清除舊題型、題文、選項、正解、參考答案、舊搶答單位及逐題押注設定，新題會建立為簡答題')
    }
    const questions=prepared.questions.map(({questionNo,cell},index)=>({questionNo,cell,...(withText?texts[index]:{})}))
    if(previewing)return {preview:true,count:questions.length,units:new Set(prepared.questions.map(q=>q.mainNo)).size,
      existingQuestions:saved.n,questions,...(token?{previewToken:token}:{})}
    const units=new Map<string,number>()
    const definitions=withText?prepared.questions.flatMap((q,index)=>{
      const memberIndex=units.get(q.mainNo)??0
      const unit=memberIndex===0?[{sql:'INSERT INTO question_unit(activity_id,id,kind,main_no,ordinal) VALUES (?,?,?,?,?)',
        params:[id,q.mainNo,q.subNo?'group':'single',q.mainNo,units.size]}]:[]
      units.set(q.mainNo,memberIndex+1)
      return [...unit,
        {sql:'INSERT INTO unit_membership VALUES (?,?,?,?)',params:[id,q.mainNo,q.questionNo,memberIndex]},
        {sql:"INSERT INTO question_definition(activity_id,question_no,ordinal,content,kind,definition_revision) VALUES (?,?,?,?,'short',0)",
          params:[id,q.questionNo,index,texts[index].content??' ']}]
    }):[]
    try {
      await db.execute([
        {
          sql: `UPDATE activity SET spreadsheet_id = ?, sheet_id = ?, sheet_title = ?, import_fingerprint = ?, revision = revision + 1
            WHERE id = ? AND phase = 'prepare' AND revision = ? AND owner_teacher_id=? AND EXISTS(SELECT 1 FROM session WHERE token_hash=? AND expires_at>?)`,
          params: [spreadsheetId, grid.sheetId, sheetName.trim(), prepared.fingerprint, id, activity.revision, owner.session!.teacher_id!, owner.session!.token_hash!, Date.now()], expectChanges: 1,
        },
        // Confirmed replacement: clear the saved definitions and their units first (allowed only while preparing).
        ...(replace === true ? ['question_correct_option', 'question_key', 'question_option', 'question_definition', 'unit_membership', 'question_unit'] : [])
          .map(table => ({ sql: `DELETE FROM ${table} WHERE activity_id = ?`, params: [id] })),
        { sql: 'DELETE FROM question WHERE activity_id = ?', params: [id] },
        ...prepared.questions.map((q) => ({
          sql: `INSERT INTO question
            (activity_id, question_no, main_no, sub_no, sheet_id, target_row, target_col, baseline_cell)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [id, q.questionNo, q.mainNo, q.subNo, grid.sheetId, q.row, q.col, JSON.stringify(q.baseline)],
        })),
        ...definitions,
      ], true)
    } catch {
      return fail(request, reply, 409, 'IMPORT_CHANGED', '活動已變更，請重新檢查活動再匯入')
    }
    return { questions }
  })
}
