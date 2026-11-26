import { createHash } from 'node:crypto'
import type Database from 'better-sqlite3'
import { record, uuid } from '../auth/validation.ts'
import { domainError } from '../activity/rules.ts'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import type { ClassroomDatabase } from '../db/writer.ts'
import type { ReceiveQueue } from '../admission/fifo.ts'
import { getSession } from '../auth/session.ts'
import { displayAuthorized } from '../sheets/display-authorization.ts'

export function commandEnvelope(input: unknown, allowedFields: string[]) {
  const body = record(input, ['requestId', 'expectedRevision', ...allowedFields])
  if (!body || !uuid(body.requestId) || typeof body.expectedRevision !== 'number' || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) return undefined
  return body as Record<string, unknown> & { requestId: string; expectedRevision: number }
}

function canonical(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(canonical)
  if (input && typeof input === 'object') return Object.fromEntries(Object.entries(input).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => [key, canonical(value)]))
  return input
}

/** Never use for password/token intent: those require the environment-key HMAC. */
export function canonicalDigest(input: unknown) {
  return createHash('sha256').update(JSON.stringify(canonical(input))).digest('hex')
}

/** Call only after fresh authorization, inside the command transaction. */
export function replayReceipt(db: Database.Database, activityId: string, requestId: string, operationScope: string, digest: string): unknown | undefined {
  const prior = db.prepare('SELECT kind,digest,response FROM operation_receipt WHERE activity_id=? AND request_id=?').get(activityId, requestId) as { kind: string; digest: string; response: string } | undefined
  if (!prior) return undefined
  if (prior.kind !== operationScope || prior.digest !== digest) return domainError('REQUEST_CONFLICT')
  return JSON.parse(prior.response)
}

export function teachingFailure(request:FastifyRequest,reply:FastifyReply,error:unknown) {
  const code=error instanceof Error&&error.message.startsWith('DOMAIN:')?error.message.slice(7):'OPERATION_FAILED'
  const messages:Record<string,string>={POLICY_ORIGIN_INVALID:'無法確認活動建立規則，請先查核',INVALID_INPUT:'請檢查輸入欄位與版本，重新送出',INVALID_QUERY:'分頁或查詢格式不正確，請重新載入',INVALID_QUESTION:'題目須1至2000字，題號及排序須有效',INVALID_OPTIONS:'單選須2至8個不同選項，並選擇唯一正解',QUESTION_EXISTS:'題號已存在，請改用編輯或其他題號',QUESTION_LIMIT:'每場最多500小題',UNIT_LIMIT:'每個題組最多20小題',INVALID_UNIT:'同一大題不能混用單題與題組',INVALID_PRIORITY:'請選擇已結算前場並確認組別配對，或明確選無優先',VERSION_CONFLICT:'資料已更新，請載入最新版本再操作',REQUEST_CONFLICT:'此操作識別已用於其他內容，請重新操作',LOGIN_REQUIRED:'登入已失效，請重新登入或加入',NOT_FOUND:'找不到這場活動或題目',WRONG_PHASE:'目前階段無法執行此操作',ROUND_CLOSED:'請先關閉本題再修改判定或參考答案',PUBLIC_SCORES_DISABLED:'本活動未啟用公用成績',CLASSROOM_NOT_READY:'此項006功能仍在開發，請先使用已完成的操作'}
  Object.assign(messages,{COURSE_LOGIN_REQUIRED:'這是課程活動，請用 Google 帳號從「我的課程」進入',CHAT_CLOSED:'活動未在作答中，頻道已關閉',CHAT_FULL:'本場訊息已達上限',RATE_LIMIT:'發言過於頻繁，請稍後再試',CONFIRM_REQUIRED:'請在確認視窗按「確認刪除」',ACTIVITY_REFERENCED:'此活動已被其他進行中或已結束的活動作為前場，不能刪除',REFERENCE_REQUIRED:'請先儲存參考答案，再用老師答案更新學習單'});Object.assign(messages,{INVALID_BATCH:'請選擇1至200個不重複的答案目標；題組作答須填完每題、使用合法選項及0至3分下注',EXPORT_IN_PROGRESS:'正式寫回尚未完成或結果不明，請先查核寫回狀態再判分',GROUP_PASSWORD_INCORRECT:'組密碼不正確，請向同組同學確認',GROUP_CREATE_CONFIRM_REQUIRED:'此組尚未建立，請確認組名及建立新組',JOIN_CLOSED:'目前活動不接受新加入，原成員可恢復登入狀態',AMBIGUOUS_CODE:'活動代碼對應多場活動，請向老師確認',DEADLINE_REACHED:'活動時間已到，不能再送出',PRIORITY_WAIT:'目前是最低分組的3秒優先時間，請稍候',MAPPING_REQUIRED:'即時展示需要先匯入學習單並對照答案格',GOOGLE_AUTH_REQUIRED:'請先完成 Google 試算表授權，再啟用即時展示',DESTINATION_IN_USE:'此分頁正由另一活動或未查明的寫入占用，請先完成查核',DISPLAY_DISABLED:'本活動未啟用即時展示',DISPLAY_NOT_DRAINED:'請先暫停即時展示並等待進行中的寫入完成',DISPLAY_OPERATION:'這是即時展示的寫入，請在展示狀態區查核'});
  const status=code==='RATE_LIMIT'?429:code==='LOGIN_REQUIRED'?401:code==='NOT_FOUND'?404:code.startsWith('INVALID_')||['QUESTION_LIMIT','UNIT_LIMIT','CONFIRM_REQUIRED'].includes(code)?400:code==='OPERATION_FAILED'?500:409
  return reply.code(status).send({code,message:messages[code]??'操作未完成，請更新畫面後重試',requestId:request.id})
}

export function registerTeachingRoutes(apps:{teacher:FastifyInstance;student:FastifyInstance},db:ClassroomDatabase,queue:ReceiveQueue) {
  const definitions=[
    {method:'PUT' as const,path:'/rules',operation:'rules-update',fields:['openingMode','priorityPolicy','previousActivityId','previousResultRevision','groupMappings','publicScoresEnabled','liveSheetEnabled','priorityEnabled','syncAfterClose','previousAutoMatch']},
    {method:'POST' as const,path:'/questions/bulk',operation:'question-bulk',fields:['count']},
    {method:'POST' as const,path:'/questions',operation:'question-create',fields:['questionNo','unitId','ordinal','content','kind','options','correctOptionId','correctOptionIds','referenceAnswer']},
    {method:'PUT' as const,path:'/questions/:questionNo',operation:'question-update',fields:['unitId','ordinal','content','kind','options','correctOptionId','correctOptionIds','referenceAnswer']},
    {method:'PUT' as const,path:'/questions/:questionNo/sheet-reference',operation:'question-sheet-reference',fields:['useReference']},
    {method:'PUT' as const,path:'/units/:unitId/wager',operation:'question-unit-wager',fields:['wagerEnabled']},
    {method:'PUT' as const,path:'/questions/:questionNo/reference',operation:'question-reference',fields:['referenceAnswer']},
    {method:'POST' as const,path:'/grading-batches',operation:'grading-batch',fields:['questionNo','status','targets']},
    {method:'POST' as const,path:'/grading-batches/:batchId/undo',operation:'grading-undo',fields:['expectedBatchRevision']},
    {method:'POST' as const,path:'/display/pause',operation:'display-pause',fields:[]},
    {method:'POST' as const,path:'/display/release',operation:'display-release',fields:[]},
  ]
  for(const definition of definitions)apps.teacher.route({method:definition.method,url:'/teacher/activities/:id'+definition.path,bodyLimit:definition.operation.startsWith('display-')?4096:definition.operation==='grading-batch'?131072:32768,handler:async(request,reply)=>{
    const params=request.params as {id:string;questionNo?:string;batchId?:string;unitId?:string}
    const body=definition.operation.startsWith('grading-')?record(request.body,['requestId',...definition.fields]):commandEnvelope(request.body,definition.fields)
    if(!body)return teachingFailure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
    if(!uuid(body.requestId))return teachingFailure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
    const pending=queue.enqueue('teacher',async()=>{
      const session=await getSession(db,request,'teacher')
      if(!session)return domainError('LOGIN_REQUIRED')
      const authorization=definition.operation==='rules-update'&&body.liveSheetEnabled===true?{displayAuthorized:displayAuthorized(session.teacher_id??'')}:{}
      return db.operation<Record<string,unknown>>(definition.operation,{...body,...authorization,id:params.id,...(params.questionNo?{questionNo:params.questionNo}:{}),...(params.batchId?{batchId:params.batchId}:{}),...(params.unitId?{unitId:params.unitId}:{}),actor:session})
    })
    if(!pending)return reply.header('Retry-After','1').code(503).send({code:'BUSY',message:'老師操作正在排隊，請稍後重試',requestId:request.id})
    try{const {replayed,...value}=await pending;return reply.header('Cache-Control','private, no-store').code(definition.operation==='question-create'&&!replayed?201:200).send(value)}catch(error){return teachingFailure(request,reply,error)}
  }})
  for(const role of ['teacher','student'] as const)for(const action of role==='teacher'?['rules','questions','progress','previous-score-sources','leaderboard','grading-batches','display-status','top-five','judgment-audit']:['questions','leaderboard','top-five','chat'])apps[role].get(`/${role}/activities/:id/${action}`,async(request,reply)=>{
    const params=request.params as {id:string}
    const session=await getSession(db,request,role)
    if(!session)return teachingFailure(request,reply,new Error('DOMAIN:LOGIN_REQUIRED'))
    if(role==='student'&&session.activity_id!==params.id)return reply.code(403).send({code:'WRONG_ACTIVITY',message:'無法查看其他活動',requestId:request.id})
    try{return reply.header('Cache-Control','private, no-store').send(await db.operation('classroom-query',{kind:action,id:params.id,query:request.query,session}))}catch(error){return teachingFailure(request,reply,error)}
  })
  // 007 student channel: same student FIFO and session proof as answer submission.
  const chatLimit=new Map<string,number>()
  apps.student.post('/student/activities/:id/chat',{bodyLimit:4096},async(request,reply)=>{
    const params=request.params as {id:string},body=record(request.body,['requestId','body'])
    if(!body||!uuid(body.requestId)||typeof body.body!=='string')return teachingFailure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
    const pending=queue.enqueue('student',async()=>{
      const session=await getSession(db,request,'student')
      if(!session)return domainError('LOGIN_REQUIRED')
      if(session.activity_id!==params.id)return domainError('NOT_FOUND')
      const now=Date.now(),last=chatLimit.get(session.token_hash??'')??0
      if(now-last<1000)return domainError('RATE_LIMIT')
      chatLimit.set(session.token_hash??'',now)
      if(chatLimit.size>5000)chatLimit.clear()
      return db.operation('chat-post',{id:params.id,...body,group:session.group_id,studentActor:session.token_hash,time:now})
    })
    if(!pending)return reply.header('Retry-After','1').code(503).send({code:'BUSY',message:'訊息正在排隊，請稍後重試',requestId:request.id})
    try{return reply.header('Cache-Control','private, no-store').send(await pending)}catch(error){return teachingFailure(request,reply,error)}
  })
  // 007 permanent deletion; the owner confirms in a confirmation window (confirmed: true).
  apps.teacher.delete('/teacher/activities/:id',{bodyLimit:4096},async(request,reply)=>{
    const params=request.params as {id:string},body=record(request.body,['requestId','confirmed'])
    if(!body||!uuid(body.requestId)||typeof body.confirmed!=='boolean')return teachingFailure(request,reply,new Error('DOMAIN:INVALID_INPUT'))
    const pending=queue.enqueue('teacher',async()=>{
      const session=await getSession(db,request,'teacher')
      if(!session)return domainError('LOGIN_REQUIRED')
      return db.operation('activity-delete',{id:params.id,...body,actor:session})
    })
    if(!pending)return reply.header('Retry-After','1').code(503).send({code:'BUSY',message:'老師操作正在排隊，請稍後重試',requestId:request.id})
    try{return reply.header('Cache-Control','private, no-store').send(await pending)}catch(error){return teachingFailure(request,reply,error)}
  })
}
