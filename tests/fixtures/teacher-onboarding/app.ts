import { randomUUID } from 'node:crypto'
import { ClassroomDatabase } from '../../../apps/server/src/db/writer'
import { createEntries } from '../../../apps/server/src/http/bootstrap'
import { registerPrepareRoutes } from '../../../apps/server/src/http/prepare-routes'
import { ReceiveQueue } from '../../../apps/server/src/admission/fifo'
export function testApp(auth={username:'',passwordHash:''}) {
 const queue=new ReceiveQueue()
 const db=new ClassroomDatabase(':memory:')
 const entries=createEntries({teacherPort:4173,studentPort:4174,studentHost:'127.0.0.1'},apps=>registerPrepareRoutes(apps,db,auth,queue))
 async function req(path:string,payload?:object,cookie?:string,role:'teacher'|'student'='teacher') {
  const host=`127.0.0.1:${role==='teacher'?4173:4174}`
  return entries[role].inject({method:payload?'POST':'GET',url:path,payload,headers:{host,origin:`http://${host}`,...(cookie?{cookie}:{})}})
 }
 async function account(username='teacher_'+randomUUID().slice(0,8)) {
  const payload={displayName:'老師',username,password:'test-password',confirmPassword:'test-password'}
  const registration=await req('/teacher/register',payload)
  const login=await req('/teacher/login',{username,password:payload.password})
  const cookie=login.cookies.map(c=>`${c.name}=${c.value}`).join('; ')
  return {cookie,registration,login,username}
 }
 return {db,entries,req,account,queue,async close(){await entries.close();await db.close()}}
}
