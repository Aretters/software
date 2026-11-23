import {configureCookies} from '../../apps/server/src/auth/session'
import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {createCloudEntry} from '../../apps/server/src/http/bootstrap'
import {ClassroomDatabase} from '../../apps/server/src/db/writer'
import {ReceiveQueue} from '../../apps/server/src/admission/fifo'
import {registerPrepareRoutes} from '../../apps/server/src/http/prepare-routes'

test('006 routes register once on the shared cloud instance and preserve role/auth/owner isolation',async()=>{
  configureCookies({secure:true})
  const db=new ClassroomDatabase(':memory:',{exclusive:true}),queue=new ReceiveQueue(),origin=new URL('https://classroom.example')
  const entries=createCloudEntry({origin,port:8080},apps=>registerPrepareRoutes(apps,db,{username:'',passwordHash:''},queue))
  const call=(url:string,payload?:object,cookie?:string)=>entries.teacher.inject({method:payload?'POST':'GET',url,payload,headers:{host:origin.host,origin:origin.origin,...(cookie?{cookie}:{})}})
  try{
    expect(entries.teacher).toBe(entries.student)
    const username='cloud_'+randomUUID().slice(0,8)
    expect((await call('/teacher/register',{displayName:'老師',username,password:'test-password',confirmPassword:'test-password'})).statusCode).toBe(201)
    const login=await call('/teacher/login',{username,password:'test-password'}),cookie=login.cookies.map(c=>`${c.name}=${c.value}`).join('; ')
    expect(String(login.headers['set-cookie'])).toContain('; Secure')
    const created=await call('/teacher/activities',{name:'006 cloud',requestId:randomUUID(),rulesVersion:'classroom-v1'},cookie),id=created.json().activityId
    expect(created.statusCode).toBe(201)
    expect((await call(`/teacher/activities/${id}/questions`,undefined,cookie)).statusCode).toBe(200)
    expect((await call(`/student/activities/${id}/questions`,undefined,cookie)).statusCode).toBe(401)
    expect((await call(`/teacher/activities/${id}/rules`)).statusCode).toBe(401)
  }finally{await entries.close();await db.close();configureCookies({secure:false})}
})
