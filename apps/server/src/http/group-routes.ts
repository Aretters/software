import {revokeRoleIntents} from './identity-routes.ts'
import type {FastifyInstance,FastifyRequest,FastifyReply} from 'fastify'
import type {ClassroomDatabase} from '../db/writer.ts'
import type {ReceiveQueue} from '../admission/fifo.ts'
import {GroupAuthLimits,AuthBusy} from '../admission/auth-limits.ts'
import {groupPasswordValid} from '../teaching/group-credentials.ts'
import {hashPassword,checkPassword} from '../auth/password.ts'
import {cookie,createToken,getSession} from '../auth/session.ts'
import {operationIntentSigner} from '../config/teaching.ts'
import {record,uuid} from '../auth/validation.ts'
import {teachingFailure} from './teaching-routes.ts'

const limits=new GroupAuthLimits()
function failure(request:FastifyRequest,reply:FastifyReply,code:string,message:string,status:number) {
  if(status===429||status===503)reply.header('Retry-After','1')
  return reply.code(status).send({code,message,requestId:request.id})
}

export async function joinClassroom(request:FastifyRequest,reply:FastifyReply,db:ClassroomDatabase,queue:ReceiveQueue,id:string,activityCode:string,groupName:string) {
  const body=record(request.body,['activityCode','groupName','groupPassword','confirmCreate'])
  if(!body||!groupPasswordValid(body.groupPassword)||body.confirmCreate!==undefined&&typeof body.confirmCreate!=='boolean')return failure(request,reply,'INVALID_GROUP_PASSWORD','請輸入6至64字、非全空白且不含控制字元的組密碼',400)
  try{operationIntentSigner()}catch{return failure(request,reply,'CONFIG_REQUIRED','老師尚未完成組密碼安全設定，請聯絡老師設定 OPERATION_INTENT_KEY',503)}
  if(!limits.canAttempt(request.ip,id,groupName))return failure(request,reply,'RATE_LIMIT','密碼嘗試過多，請一分鐘後重試',429)
  const [credential]=await db.execute<[{id:string;scrypt_hash:string;credential_revision:number}|undefined]>([{sql:'SELECT g.id,c.scrypt_hash,c.credential_revision FROM activity_group g JOIN group_credential c ON c.activity_id=g.activity_id AND c.group_id=g.id WHERE g.activity_id=? AND g.normalized_name=?',params:[id,groupName],mode:'get'}])
  if(!credential&&body.confirmCreate!==true)return failure(request,reply,'GROUP_CREATE_CONFIRM_REQUIRED','此組尚未建立，請確認組名並勾選建立新組',409)
  try{
    const password=body.groupPassword
    const result=await limits.compute(async()=>credential?{verified:await checkPassword(password,credential.scrypt_hash),newHash:undefined}:{verified:false,newHash:await hashPassword(password)})
    if(credential&&!result.verified){limits.failed(request.ip,id,groupName);return failure(request,reply,'GROUP_PASSWORD_INCORRECT','組密碼不正確，請向同組同學確認',403)}
    const token=createToken()
    const pending=queue.enqueue('student',()=>db.operation('classroom-join',{id,activityCode,groupName,expectedGroupId:credential?.id??null,expectedCredentialRevision:credential?.credential_revision??0,confirmCreate:body.confirmCreate===true,...result,tokenHash:token.hash,expires:token.expires}))
    if(!pending)return failure(request,reply,'BUSY','加入正在排隊，請稍後再試',503)
    const joined=await pending
    // Joining or switching group starts a new browser generation for pending Google intents.
    revokeRoleIntents(request,'student')
    return reply.header('Set-Cookie',cookie('student',token.token)).header('Cache-Control','private, no-store').code(201).send(joined)
  }catch(error){
    if(error instanceof AuthBusy)return failure(request,reply,'AUTH_BUSY','密碼驗證正在處理，請稍後重試',503)
    return teachingFailure(request,reply,error)
  }
}

export function registerGroupRoutes(teacher:FastifyInstance,db:ClassroomDatabase,queue:ReceiveQueue){
  teacher.post<{Params:{id:string;groupId:string}}>('/teacher/activities/:id/groups/:groupId/password-reset',async(request,reply)=>{
    const body=record(request.body,['newPassword','requestId','expectedCredentialRevision'])
    if(!body||!groupPasswordValid(body.newPassword)||!uuid(body.requestId)||typeof body.expectedCredentialRevision!=='number'||!Number.isSafeInteger(body.expectedCredentialRevision)||body.expectedCredentialRevision<1)return failure(request,reply,'INVALID_INPUT','請提供有效新密碼、版本與操作識別',400)
    const session=await getSession(db,request,'teacher')
    if(!session)return failure(request,reply,'LOGIN_REQUIRED','請重新登入老師帳號',401)
    try{
      const signer=operationIntentSigner(),digest=signer(JSON.stringify(['password-reset',request.params.id,request.params.groupId,session.teacher_id,body.requestId,body.expectedCredentialRevision,body.newPassword]))
      const password=body.newPassword,newHash=await limits.compute(()=>hashPassword(password))
      const pending=queue.enqueue('teacher',()=>db.operation('group-reset',{id:request.params.id,groupId:request.params.groupId,requestId:body.requestId,expectedCredentialRevision:body.expectedCredentialRevision,newHash,digest,actor:session}))
      if(!pending)return failure(request,reply,'BUSY','老師操作正在排隊，請稍後重試',503)
      return await pending
    }catch(error){if(error instanceof AuthBusy)return failure(request,reply,'AUTH_BUSY','密碼驗證正在處理，請稍後重試',503);if(error instanceof Error&&!error.message.startsWith('DOMAIN:'))return failure(request,reply,'CONFIG_REQUIRED','請確認組密碼安全設定後重試',503);return teachingFailure(request,reply,error)}
  })
}
