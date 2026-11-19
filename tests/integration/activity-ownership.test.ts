import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {testApp} from '../fixtures/teacher-onboarding/app'
import {registerLiveRoutes} from '../../apps/server/src/http/live-routes'
import {registerEndRoute} from '../../apps/server/src/http/end-route'
import {registerViewRoutes} from '../../apps/server/src/http/view-routes'
import {registerImportRoutes} from '../../apps/server/src/sheets/import-route'
import {registerExportRoute} from '../../apps/server/src/sheets/export-route'
import {ReceiveQueue} from '../../apps/server/src/admission/fifo'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'
import type {GoogleSheets} from '../../apps/server/src/sheets/client'
test('all teacher activity routes refuse another owner before Google calls',async()=>{
 const app=testApp();let calls=0
 const sheets={read:async()=>{calls++;throw Error()},write:async()=>{calls++;throw Error()}} as unknown as GoogleSheets
 const q=new ReceiveQueue()
 registerLiveRoutes(app.entries,app.db,q);registerEndRoute(app.entries.teacher,app.db,q);registerViewRoutes(app.entries,app.db)
 registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),sheets,'missing')
 registerExportRoute(app.entries.teacher,app.db,sheets)
 try{
  const a=await app.account(),b=await app.account()
  const activity=(await app.req('/teacher/activities',{name:'A only',requestId:randomUUID()},a.cookie)).json()
  for(const route of ['view','start','end','import','export']) {
   const res=await app.req(`/teacher/activities/${activity.activityId}/${route}`,route==='view'?undefined:route==='import'?{spreadsheetId:'test',sheetName:'學習單',expectedCount:1}:{},b.cookie)
   expect(res.statusCode,route).toBe(404)
   expect(res.body).not.toContain('A only')
  }
  expect(calls).toBe(0)
  expect((await app.req(`/teacher/activities/${activity.activityId}/view`,undefined,a.cookie)).statusCode).toBe(200)
 }finally{await app.close()}
})

test.each(['logout','phase'])('import revalidates authority and revision after external IO: %s',async(change)=>{
 const app=testApp();let during:()=>Promise<void>=async()=>{}
 const sheets={read:async()=>{await during();return {sheetId:1,cells:{B4:'題號',G4:'作答',B5:1},merges:[]}}} as unknown as GoogleSheets
 registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),sheets,'missing')
 try{
  const a=await app.account()
  const activity=(await app.req('/teacher/activities',{name:'受保護課堂',requestId:randomUUID()},a.cookie)).json()
  during=async()=>{
   if(change==='logout')await app.req('/teacher/logout',{},a.cookie)
   else await app.db.execute([{sql:"UPDATE activity SET phase='answer',revision=revision+1 WHERE id=?",params:[activity.activityId]}])
  }
  const imported=await app.req(`/teacher/activities/${activity.activityId}/import`,{spreadsheetId:'test-sheet',sheetName:'學習單',expectedCount:1},a.cookie)
  expect(imported.statusCode).toBe(409)
  const [count]=await app.db.execute([{sql:'SELECT COUNT(*) n FROM question',mode:'get'}]);expect(count).toEqual({n:0})
 }finally{await app.close()}
})
