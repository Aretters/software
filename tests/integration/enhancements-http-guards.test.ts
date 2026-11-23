import { expect,test } from 'vitest'
import { randomUUID } from 'node:crypto'
import { testApp } from '../fixtures/teacher-onboarding/app'

test('new HTTP commands enforce owner, host/origin, body limits, input allowlist and revoked replay',async()=>{
  const f=testApp()
  try{
    const owner=await f.account(),other=await f.account()
    const created=await f.req('/teacher/activities',{name:'006',rulesVersion:'classroom-v1',requestId:randomUUID()},owner.cookie)
    const id=created.json().activityId,url=`/teacher/activities/${id}/questions`
    expect((await f.req(url,undefined,owner.cookie)).statusCode).toBe(200)
    expect((await f.req(url,undefined,other.cookie)).statusCode).toBe(404)
    const question={questionNo:'1',unitId:'1',ordinal:0,kind:'short',content:'題目',expectedRevision:0,requestId:randomUUID()}
    expect((await f.req(url,{...question,unknown:true},owner.cookie)).statusCode).toBe(400)
    expect((await f.entries.teacher.inject({method:'POST',url,headers:{host:'wrong',origin:'http://wrong',cookie:owner.cookie},payload:question})).statusCode).toBe(403)
    expect((await f.entries.teacher.inject({method:'POST',url,headers:{host:'127.0.0.1:4173',origin:'http://wrong',cookie:owner.cookie},payload:question})).statusCode).toBe(403)
    expect((await f.req(url,{...question,content:'x'.repeat(33000)},owner.cookie)).statusCode).toBe(413)
    expect((await f.req(url,question,owner.cookie)).statusCode).toBe(201)
    expect((await f.req(url,question,owner.cookie)).statusCode).toBe(200)
    await f.db.execute([{sql:"DELETE FROM session WHERE role='teacher'"}])
    expect((await f.req(url,question,owner.cookie)).statusCode).toBe(401)
  }finally{await f.close()}
})
