import { randomUUID, randomInt } from 'node:crypto'
import { tokenHash } from '../../apps/server/src/auth/session'
import { canonicalDigest } from '../../apps/server/src/http/teaching-routes'
import type { ClassroomDatabase } from '../../apps/server/src/db/writer'

/** Isolated historical data only. Never an HTTP bypass or a production worker command. */
export async function seedHistoricalActivity(db: ClassroomDatabase, cookie: string, body: Record<string, unknown>, courseId: string | null = null) {
  const token = /(?:^|;\s*)buzzer_teacher=([a-f0-9]{64})/.exec(cookie)?.[1]
  if (!token) throw Error('Historical fixture needs a teacher cookie')
  const [actor] = await db.execute<[{teacher_id:string}]>([{sql:'SELECT teacher_id FROM session WHERE token_hash=?',params:[tokenHash(token)],mode:'get'}])
  const id=randomUUID(), code=String(randomInt(1000000)).padStart(6,'0'), requestId=String(body.requestId), name=String(body.name).trim()
  const classroom=body.rulesVersion==='classroom-v1', edition=body.rulesEdition===2?2:1, profile=String(body.profile??'extended'), duration=(body.durationSeconds??null) as number|null
  const response={activityId:id,activityCode:code,name,phase:'prepare',mode:'scoring-priority',profile,...(classroom?{rulesVersion:'classroom-v1',rulesEdition:edition}:{})}
  const intent=JSON.stringify({profile,durationSeconds:duration})
  const digest=classroom?canonicalDigest({actor:actor.teacher_id,operation:'classroom-create',name,profile:'extended',duration,rulesVersion:'classroom-v1',...(edition===2?{rulesEdition:2}:{})}):intent
  await db.execute([
    {sql:"INSERT INTO activity(id,activity_code,name,owner_teacher_id,mode,bonus_profile,duration_seconds,course_id) VALUES (?,?,?,?,'scoring-priority',?,?,?)",params:[id,code,name,actor.teacher_id,profile,duration,courseId]},
    ...(classroom?[{sql:'INSERT INTO activity_rules(activity_id,rules_edition) VALUES (?,?)',params:[id,edition]}]:[]),
    {sql:'INSERT INTO create_operation VALUES (?,?,?,?,?)',params:[actor.teacher_id,requestId,name,id,Date.now()]},
    {sql:'INSERT INTO operation_receipt VALUES (?,?,?,?,?)',params:[id,requestId,classroom?'classroom-create':'create-intent',digest,classroom?JSON.stringify(response):intent]},
  ],true)
  return response
}
