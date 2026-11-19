import {test,expect} from 'vitest'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {scryptSync} from 'node:crypto'
import {legacyDatabase} from '../fixtures/teacher-onboarding/legacy-db'
import {ClassroomDatabase} from '../../apps/server/src/db/writer'
import {createEntries} from '../../apps/server/src/http/bootstrap'
import {registerPrepareRoutes} from '../../apps/server/src/http/prepare-routes'
test('only original environment login claims legacy activities; registrations cannot claim or reserve it',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'legacy-teacher-')),path=join(folder,'db.sqlite')
 legacyDatabase(path).close()
 const db=new ClassroomDatabase(path),salt=Buffer.alloc(16,1)
 const passwordHash=`scrypt:${salt.toString('hex')}:${scryptSync('legacy-password',salt,64).toString('hex')}`
 const entries=createEntries({teacherPort:4173,studentPort:4174,studentHost:'127.0.0.1'},apps=>registerPrepareRoutes(apps,db,{username:'原老師',passwordHash}))
 const post=(url:string,payload:object)=>entries.teacher.inject({method:'POST',url,payload,headers:{host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173'}})
 try{
  expect((await post('/teacher/register',{displayName:'新老師',username:'new_teacher',password:'test-password',confirmPassword:'test-password'})).statusCode).toBe(201)
  let [old]=await db.execute([{sql:"SELECT owner_teacher_id FROM activity WHERE id='old'",mode:'get'}])
  expect(old).toEqual({owner_teacher_id:null})
  expect((await post('/teacher/login',{username:'原老師',password:'wrong-password'})).statusCode).toBe(401)
  const login=await post('/teacher/login',{username:'原老師',password:'legacy-password'})
  expect(login.statusCode).toBe(200)
  ;[old]=await db.execute([{sql:"SELECT owner_teacher_id FROM activity WHERE id='old'",mode:'get'}])
  expect(old).toEqual({owner_teacher_id:login.json().teacher.id})
  const [answer]=await db.execute([{sql:'SELECT answer_text FROM submission',mode:'get'}]);expect(answer).toEqual({answer_text:'保留答案'})
 }finally{await entries.close();await db.close();rmSync(folder,{recursive:true,force:true})}
})
