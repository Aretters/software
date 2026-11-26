import {test,expect,vi} from 'vitest'
import {randomUUID,generateKeyPairSync,createVerify} from 'node:crypto'
import {classroomFlow,short} from '../fixtures/enhancements/flow'
import {GoogleSheets,SheetsRequestError} from '../../apps/server/src/sheets/client'
import {ServiceAccountAuth,parseServiceAccount,assertSheetShared,serviceScopes} from '../../apps/server/src/sheets/service-account'
import {registerExportRoute} from '../../apps/server/src/sheets/export-route'
import {registerImportRoutes} from '../../apps/server/src/sheets/import-route'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'

// Sheets writeback follows the OpenSpec group: imported activities always write back after a question closes,
// and the cloud server reads and writes with its own service account.

const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const keyJson=JSON.stringify({type:'service_account',client_email:'buzzer@project.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'}),token_uri:'https://oauth2.googleapis.com/token'})

test('service account key: JSON or base64 accepted, anything else refused or treated as not configured',()=>{
 expect(parseServiceAccount(undefined)).toBeUndefined()
 expect(parseServiceAccount('  ')).toBeUndefined()
 expect(parseServiceAccount(keyJson)?.client_email).toBe('buzzer@project.iam.gserviceaccount.com')
 expect(parseServiceAccount(Buffer.from(keyJson).toString('base64'))?.client_email).toBe('buzzer@project.iam.gserviceaccount.com')
 expect(()=>parseServiceAccount('{"type":"authorized_user"}')).toThrow('服務帳戶')
 expect(()=>parseServiceAccount('not json at all')).toThrow('JSON')
})

test('the service account signs a JWT bearer grant with the key, caches the token and refreshes it before expiry',async()=>{
 let now=1_000_000
 const request=vi.fn<typeof fetch>(async(_url,init)=>{
  const assertion=new URLSearchParams(String(init?.body)).get('assertion')!
  const [head,claims,signature]=assertion.split('.')
  expect(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey,Buffer.from(signature,'base64url'))).toBe(true)
  expect(JSON.parse(Buffer.from(claims,'base64url').toString())).toMatchObject({iss:'buzzer@project.iam.gserviceaccount.com',aud:'https://oauth2.googleapis.com/token',scope:serviceScopes.join(' ')})
  return Response.json({access_token:'token-'+request.mock.calls.length,expires_in:3600})
 })
 const auth=new ServiceAccountAuth(parseServiceAccount(keyJson)!,request,()=>now)
 expect(auth.bearerToken).toBeUndefined()
 const [a,b]=await Promise.all([auth.token(),auth.token()])
 expect([a,b,request.mock.calls.length]).toEqual(['token-1','token-1',1])
 now+=3000*1000;expect(await auth.token()).toBe('token-1')
 now+=560*1000;expect(await auth.token()).toBe('token-2') // within a minute of expiry
 // GoogleSheets asks the service account for a token on demand.
 const sheets=new GoogleSheets(auth,'',vi.fn<typeof fetch>(async(_url,init)=>{expect((init?.headers as Record<string,string>).Authorization).toBe('Bearer token-2');return Response.json({sheets:[{properties:{title:'學習單'}}]})}))
 expect(await sheets.titles('sheet-1')).toEqual(['學習單'])
 const failing=new ServiceAccountAuth(parseServiceAccount(keyJson)!,vi.fn<typeof fetch>(async()=>Response.json({error:'invalid_grant'},{status:400})))
 await expect(failing.token()).rejects.toThrow('服務帳戶授權')
})

function google(titles:string[],marker:string|null,permissions:{type:string;role:string}[],sheetStatus=200){
 return vi.fn<typeof fetch>(async(url)=>{
  const u=String(url)
  if(u.startsWith('https://oauth2.googleapis.com'))return Response.json({access_token:'t',expires_in:3600})
  if(u.includes('/drive/v3/'))return Response.json({permissions})
  if(sheetStatus!==200)return new Response('{}',{status:sheetStatus})
  if(u.includes('fields=sheets(properties(title))')||u.includes('fields=sheets%28properties%28title%29%29'))return Response.json({sheets:titles.map(title=>({properties:{title}}))})
  return Response.json({sheets:[{properties:{sheetId:9,title:'課程設定'},data:[{rowData:marker===null?[]:[{values:[{userEnteredValue:{stringValue:marker}}]}]}]}]})
 })
}
const shared=async(fetcher:ReturnType<typeof google>,course:string|null)=>{
 const auth=new ServiceAccountAuth(parseServiceAccount(keyJson)!,fetcher)
 return assertSheetShared(auth,new GoogleSheets(auth,'',fetcher),'sheet-1',course,fetcher)
}

test('sharing rule: "anyone with the link: editor", or a private copy marked with this course code (both ways, like the OpenSpec group)',async()=>{
 expect(await shared(google(['學習單'],null,[{type:'user',role:'owner'},{type:'anyone',role:'writer'}]),null)).toBe('link')
 await expect(shared(google(['學習單'],null,[{type:'anyone',role:'reader'}]),null)).rejects.toThrow('知道連結的任何人')
 expect(await shared(google(['學習單','課程設定'],'ABCDEFGH23',[]),'ABCDEFGH23')).toBe('marked')
 await expect(shared(google(['學習單','課程設定'],'OTHERCOURSE',[{type:'anyone',role:'writer'}]),'ABCDEFGH23')).rejects.toThrow('課程代碼與目前課程不符')
 await expect(shared(google(['學習單','課程設定'],'ABCDEFGH23',[{type:'anyone',role:'writer'}]),null)).rejects.toThrow('不符')
 const hidden=shared(google([],null,[],404),'ABCDEFGH23')
 await expect(hidden).rejects.toBeInstanceOf(SheetsRequestError)
 await expect(hidden).rejects.toThrow('buzzer@project.iam.gserviceaccount.com')
})

test('imported edition 2 activities always write back after a question closes: no choice, nothing while open, no second manual writer',async()=>{
 const sheets=new GoogleSheets(new DesktopSheetsOAuth(),'')
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'},{questionNo:'2'}],groups:['甲','乙']},app=>registerExportRoute(app.entries.teacher,app.db,sheets))
 const desired=async(questionNo:string)=>{const [row]=await f.db.execute<[{v:string}|undefined]>([{sql:'SELECT desired_value_json AS v FROM display_selection WHERE activity_id=? AND question_no=?',params:[f.id,questionNo],mode:'get'}]);return row?JSON.parse(row.v):undefined}
 try{
  await f.setTime("UPDATE activity SET spreadsheet_id='sheet-1',sheet_id=0,sheet_title='學習單',import_fingerprint='x' WHERE id=?",[f.id])
  await f.setTime("UPDATE question SET sheet_id=0,target_row=CASE question_no WHEN '1' THEN 4 ELSE 5 END,target_col=6,baseline_cell='\"\"' WHERE activity_id=?",[f.id])
  // The client can no longer pick "off" or "live": the request's sync fields are ignored.
  const [r]=await f.db.execute<[{v:number}]>([{sql:'SELECT rules_revision AS v FROM activity_rules WHERE activity_id=?',params:[f.id],mode:'get'}])
  expect((await f.put(f.base+'/rules',{openingMode:'sequential',priorityPolicy:'lowest-current',publicScoresEnabled:false,liveSheetEnabled:true,syncAfterClose:false,expectedRevision:r.v,requestId:randomUUID()})).statusCode).toBe(200)
  const rules=async()=>(await f.db.execute<[{live:number;sync:number}]>([{sql:'SELECT live_sheet_enabled AS live,sync_after_close AS sync FROM activity_rules WHERE activity_id=?',params:[f.id],mode:'get'}]))[0]
  expect(await rules()).toEqual({live:0,sync:0})
  expect((await f.start()).statusCode).toBe(200)
  expect(await rules()).toEqual({live:1,sync:1})
  await f.submit('甲','1',[short('1','甲答',1)]);await f.submit('乙','1',[short('1','乙答',1)])
  expect(await desired('1')).toBeUndefined() // open question: nothing written, nobody sees the fastest answer
  await f.closeUnit('1')
  expect(await desired('1')).toBe('甲答（甲）')
  expect(await desired('2')).toBeUndefined()
  await f.end()
  const manual=await f.req(f.base+'/export',{expectedResultRevision:0,requestId:randomUUID()},f.owner.cookie)
  expect([manual.statusCode,manual.json().code]).toEqual([409,'AUTO_SYNC'])
 }finally{await f.close()}
},30000)

test('activities without an imported sheet start without sync; the status route reports service-account mode',async()=>{
 const auth=new ServiceAccountAuth(parseServiceAccount(keyJson)!)
 const sheets=new GoogleSheets(auth,'')
 const f=await classroomFlow({edition:2,questions:[{questionNo:'1'}],groups:['甲']},app=>registerImportRoutes(app.entries.teacher,app.db,new DesktopSheetsOAuth(),sheets,'unused.json',undefined,undefined,auth))
 try{
  expect((await f.start()).statusCode).toBe(200)
  const [rules]=await f.db.execute<[{live:number}]>([{sql:'SELECT live_sheet_enabled AS live FROM activity_rules WHERE activity_id=?',params:[f.id],mode:'get'}])
  expect(rules.live).toBe(0)
  expect((await f.req('/teacher/google/status',undefined,f.owner.cookie)).json()).toEqual({serviceAccount:true,email:'buzzer@project.iam.gserviceaccount.com'})
  expect((await f.req('/teacher/google/authorize',{},f.owner.cookie)).json()).toEqual({authorized:true,serviceAccount:true})
  expect((await f.req('/teacher/google/status',undefined)).statusCode).toBe(401)
 }finally{await f.close()}
},30000)
