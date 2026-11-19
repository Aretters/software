import {test,expect} from 'vitest'
import {DesktopSheetsOAuth} from '../../apps/server/src/sheets/oauth'
import {TeacherSheetsClients} from '../../apps/server/src/sheets/teacher-clients'
const config={installed:{client_id:'test-id',client_secret:'test-secret'}}
const callback=async(url:URL)=>{
 const target=new URL(url.searchParams.get('redirect_uri')!)
 target.searchParams.set('state',url.searchParams.get('state')!);target.searchParams.set('code','fake')
 await fetch(target)
}
test('teachers get distinct memory clients; CLI token never appears in web clients',async()=>{
 const manager=new TeacherSheetsClients('test-sheet',()=>new DesktopSheetsOAuth(async()=>Response.json({access_token:'only-A',expires_in:3600})))
 const a=manager.forTeacher('A'),b=manager.forTeacher('B')
 expect(a).not.toBe(b);expect(manager.forTeacher('A')).toBe(a)
 await a.oauth.authorize(config,callback)
 expect(a.oauth.bearerToken).toBe('only-A');expect(b.oauth.bearerToken).toBeUndefined()
 await expect(b.sheets.read('test-sheet','學習單')).rejects.toThrow('Google 授權')
 const cli=new DesktopSheetsOAuth(async()=>Response.json({access_token:'CLI-only',expires_in:3600}))
 await cli.authorize(config,callback)
 expect(b.oauth.bearerToken).toBeUndefined()
 manager.clear()
 expect(manager.forTeacher('A').oauth.bearerToken).toBeUndefined()
})
test('logout or switching session during consent prevents exchange or storage',async()=>{
 let valid=true,exchanges=0
 const oauth=new DesktopSheetsOAuth(async()=>{exchanges++;return Response.json({access_token:'never-stored',expires_in:3600})})
 await expect(oauth.authorize(config,async url=>{valid=false;await callback(url)},async()=>valid)).rejects.toThrow('會話已變更')
 expect(exchanges).toBe(0);expect(oauth.bearerToken).toBeUndefined()
 valid=true
 const during=new DesktopSheetsOAuth(async()=>{valid=false;return Response.json({access_token:'never-stored',expires_in:3600})})
 await expect(during.authorize(config,callback,async()=>valid)).rejects.toThrow('會話已變更')
 expect(during.bearerToken).toBeUndefined()
})
