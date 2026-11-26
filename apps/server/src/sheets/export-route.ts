import { managedExport,verifyLayout } from './managed-export.ts';
import { verifyDisplayLayout } from './display-worker.ts';
import type { ExportPlan } from './export-state.ts';
import { record,uuid } from '../auth/validation.ts';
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
    const [profile]=await db.execute<[{bonus_profile:string}]>([{sql:'SELECT bonus_profile FROM activity WHERE id=?',params:[id],mode:'get'}]);
    // Edition 2 imported activities are written back automatically after each question closes (OpenSpec parity); no second writer.
    const [auto]=await db.execute<[{n:number}|undefined]>([{sql:'SELECT 1 AS n FROM activity_rules WHERE activity_id=? AND rules_edition=2 AND live_sheet_enabled=1 AND sync_after_close=1',params:[id],mode:'get'}]);
    if(auto)return fail(request,reply,409,'AUTO_SYNC','這場活動在每題關閉後自動寫回學習單；請查看同步狀態，失敗時按「重試同步」');
    if(profile.bonus_profile==='extended'){
      const b=record(request.body,['requestId','expectedResultRevision']);if(!b||!uuid(b.requestId)||!Number.isInteger(b.expectedResultRevision)||Number(b.expectedResultRevision)<0)return fail(request,reply,400,'INVALID_EXPORT','請提供目前結果版本與有效寫回操作識別');
      try{
        const actor={teacher_id:owner.session.teacher_id,token_hash:owner.session.token_hash};
        const plan=await db.operation<ExportPlan&{replayed?:boolean}>('export-claim',{id,...b,actor});
        if(plan.replayed)return {status:plan.status,operationId:plan.operationId};
        const selected=clients?.forTeacher(owner.session.teacher_id!).sheets??sheets;
        const state=async(kind:string,extra:Record<string,unknown>={})=>db.operation(kind,{id,actor,operationId:plan.operationId,fence:plan.fence,...extra});
        return await managedExport(selected,plan,state);
      }catch(error){const code=error instanceof Error?error.message.replace('DOMAIN:',''):'EXPORT_FAILED';return fail(request,reply,error instanceof SheetsRequestError?error.status:409,code,'無法安全寫回：請檢查結果版本、Google授權與寫回狀態，未知結果須先查核');}
    }

    if (active.has(id)) return fail(request, reply, 409, 'EXPORT_PENDING', '這個活動正在寫回，請稍候')
    active.add(id)
    const attempt = randomUUID()
    let recorded = false,mutationIssued=false,mutationUncertain=false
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
      const actor={teacher_id:owner.session.teacher_id,token_hash:owner.session.token_hash}
      const claim=await db.operation<{verifyBeforeRetry:boolean}>('legacy-export-claim',{id,actor,attempt,digest})
      recorded = true
      const selected=clients?.forTeacher(owner.session!.teacher_id!).sheets??sheets
      const guarded={
        read:async(...args:Parameters<GoogleSheets['read']>)=>{
          if((await ownedActivity(db,request,id)).status!==200)throw new Error('老師會話已變更')
          return selected.read(...args)
        },
        write:async(...args:Parameters<GoogleSheets['write']>)=>{
          if((await ownedActivity(db,request,id)).status!==200)throw new Error('老師會話已變更')
          mutationIssued=true
          try{return await selected.write(...args)}catch(error){mutationUncertain=true;throw error}
        },
      } as GoogleSheets
      const checked = await exportAnswers(guarded, { ...activity, questions }, claim.verifyBeforeRetry)
      const status=mutationUncertain?'unknown':checked
      await db.operation('legacy-export-finish',{id,actor,attempt,status})
      return { status }
    } catch (error) {
      if (recorded) await db.operation('legacy-export-finish',{id,actor:{teacher_id:owner.session.teacher_id,token_hash:owner.session.token_hash},attempt,status:mutationIssued?'unknown':'failed'}).catch(()=>{});
      if(error instanceof Error&&error.message==='DOMAIN:DESTINATION_IN_USE')return fail(request,reply,409,'DESTINATION_IN_USE','此分頁正由另一活動或未查明的寫入占用，請先完成查核');
      if (error instanceof SheetsRequestError) return fail(request, reply, error.status, 'EXPORT_FAILED', error.message)
      return fail(request, reply, 500, 'EXPORT_FAILED', '無法驗證寫回，請查核原表')
    } finally {
      active.delete(id)
    }
  })
  teacher.get<{Params:{id:string}}>('/teacher/activities/:id/export-status',async(req,reply)=>{
    const owner=await ownedActivity(db,req,req.params.id);if(owner.status!==200)return fail(req,reply,owner.status,'ACTIVITY_ACCESS','請登入並使用自己的活動');
    const state=await db.operation<{operation_id:string;status:string;fence:number}|null>('export-status',{id:req.params.id,actor:{teacher_id:owner.session.teacher_id,token_hash:owner.session.token_hash}});
    return {operationId:state?.operation_id??null,status:state?.status??'idle'};
  });
  teacher.post<{Params:{id:string}}>('/teacher/activities/:id/export-recovery',async(req,reply)=>{
    const owner=await ownedActivity(db,req,req.params.id);if(owner.status!==200)return fail(req,reply,owner.status,'ACTIVITY_ACCESS','請登入並使用自己的活動');
    const b=record(req.body,['operationId','requestId']);if(!b||!uuid(b.operationId)||!uuid(b.requestId))return fail(req,reply,400,'INVALID_RECOVERY','請提供有效查核操作識別');
    const actor={teacher_id:owner.session.teacher_id,token_hash:owner.session.token_hash},id=req.params.id;
    try{
      const status=await db.operation<{fence:number;status:string;purpose?:string}|null>('export-status',{id,actor});if(!status||status.status!=='unknown')return fail(req,reply,409,'EXPORT_STATE','目前沒有待查核的未知寫回');
      if(status.purpose==='display'){
        // Display plans are immutable per operation; only terminal evidence plus a full readback can settle them.
        const data=await db.operation<Parameters<typeof verifyDisplayLayout>[0]&{spreadsheetId:string;sheetTitle:string;terminal:boolean;items:{questionNo:string;row:number;col:number;before:unknown;expected:unknown}[]}>('display-recovery-data',{id,actor,operationId:b.operationId});
        const grid=await (clients?.forTeacher(owner.session.teacher_id!).sheets??sheets).read(data.spreadsheetId,data.sheetTitle);verifyDisplayLayout(data,grid);
        if(!data.terminal)return {status:'unknown',message:'舊寫入是否終止仍不明，保持鎖定；不能只因讀回吻合就重送'};
        const value=(i:{row:number;col:number})=>grid.cells[cellAddress(i.row,i.col)]??null;
        const result=data.items.every(i=>value(i)===i.expected)?'success':data.items.every(i=>value(i)===i.before)?'failed':'unknown';
        if(result!=='unknown')await db.operation('display-recovery-finish',{id,actor,operationId:b.operationId,result,verified:Object.fromEntries(data.items.map(i=>[i.questionNo,value(i)]))});
        return {status:result,message:result==='unknown'?'存在混合或非預期值，保持鎖定，請人工查核':'查核完成'};
      }
      const plan=await db.operation<ExportPlan&{terminal:boolean}>('export-recovery-data',{id,actor,operationId:b.operationId,fence:status.fence});
      const grid=await (clients?.forTeacher(owner.session.teacher_id!).sheets??sheets).read(plan.spreadsheetId,plan.sheetTitle);verifyLayout(plan,grid);
      if(!plan.terminal)return {status:'unknown',message:'舊寫入是否終止仍不明，保持鎖定；不能只因讀回吻合就重送'};
      const result=plan.cells.every(c=>(grid.cells[cellAddress(c.row,c.col)]??null)===c.expected)?'success':plan.cells.every(c=>(grid.cells[cellAddress(c.row,c.col)]??null)===c.previous)?'failed':'unknown';
      if(result!=='unknown')await db.operation('export-finish',{id,actor,operationId:b.operationId,fence:status.fence,status:result,recovery:true});
      return {status:result,message:result==='unknown'?'存在混合或非預期值，保持鎖定，請人工查核':'查核完成'};
    }catch{return fail(req,reply,409,'EXPORT_UNKNOWN','目前無法確認，保持鎖定，請檢查原表與授權');}
  });

}
