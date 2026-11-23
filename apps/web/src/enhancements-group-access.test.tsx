// @vitest-environment jsdom
import React,{act} from 'react'
import {test,expect,vi} from 'vitest'
import {dom,input,click,submit,deferred} from '../../../tests/fixtures/enhancements/dom'
import {Join} from './student/Join'
const control=vi.hoisted(()=>({answerMode:false}))
vi.mock('./api/useActivityView',()=>({useActivityView:(_role:string,id?:string)=>({view:control.answerMode&&id?{phase:'answer',mode:'scoring-priority',rulesVersion:'classroom-v1',questions:[],units:[],submissions:[],publicScoresEnabled:false,wagerScore:0,speedScore:0}:undefined,error:'',unauthorized:false,timeSync:{epoch:0,monotonic:0}})}))

test('new group requires confirmation, preserves exact password, suppresses double-click and joins an ongoing activity without saving secrets',async()=>{
 control.answerMode=true;sessionStorage.clear();const f=dom(),success=deferred<Response>(),bodies:Record<string,unknown>[]=[]
 vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{
  if(url==='/student/session')return Response.json({message:'請加入'},{status:401})
  if(options?.method){bodies.push(JSON.parse(String(options.body)));if(bodies.length===1)return Response.json({message:'請確認建立新組'},{status:409});return success.promise}
  return Response.json({items:[],nextCursor:null})
 }))
 try{
  await f.render(<Join/>);await input(f.el.querySelector<HTMLInputElement>('[name=activityCode]')!,'123456');await input(f.el.querySelector<HTMLInputElement>('[name=groupName]')!,' A ');await input(f.el.querySelector<HTMLInputElement>('[name=groupPassword]')!,'  group-password  ')
  await submit(f.el.querySelector('form')!);expect(f.el.textContent).toContain('請確認建立');expect(bodies[0]).toMatchObject({groupName:'A',groupPassword:'  group-password  ',confirmCreate:false})
  await click(f.el.querySelector<HTMLInputElement>('[name=confirmCreate]')!);await submit(f.el.querySelector('form')!);await submit(f.el.querySelector('form')!);expect(bodies).toHaveLength(2);expect(bodies[1].confirmCreate).toBe(true);expect(f.el.querySelector('button')?.disabled).toBe(true)
  await act(async()=>success.resolve(Response.json({activityId:'a',groupName:'A',groupId:'g',localGeneration:'gen'},{status:201})))
  expect(f.el.textContent).toContain('本組作答');expect(f.el.textContent).toContain('等待老師開題');expect(f.el.querySelector('[type=password]')).toBeNull();expect(JSON.stringify({...sessionStorage})).not.toContain('group-password')
 }finally{await f.close();vi.unstubAllGlobals();control.answerMode=false}
})

test.each([[403,'組密碼不正確'],[429,'嘗試過多'],[503,'目前忙碌']])('join failure %i preserves form and never creates/retries another group automatically',async(status,message)=>{
 control.answerMode=false;const f=dom(),bodies:Record<string,unknown>[]=[]
 vi.stubGlobal('fetch',vi.fn(async(_url:string,options?:RequestInit)=>{if(options?.method){bodies.push(JSON.parse(String(options.body)));return Response.json({message},{status})}return Response.json({message:'請加入'},{status:401})}))
 try{
  await f.render(<Join/>);await input(f.el.querySelector<HTMLInputElement>('[name=activityCode]')!,'12345');await input(f.el.querySelector<HTMLInputElement>('[name=groupName]')!,'A');await input(f.el.querySelector<HTMLInputElement>('[name=groupPassword]')!,'same-password')
  await submit(f.el.querySelector('form')!);expect(bodies).toHaveLength(0)
  await input(f.el.querySelector<HTMLInputElement>('[name=activityCode]')!,'123456');await submit(f.el.querySelector('form')!);expect(bodies).toHaveLength(1);expect(f.el.querySelector('[role=alert]')?.textContent).toContain(message);expect(f.el.querySelector<HTMLInputElement>('[name=groupPassword]')?.value).toBe('same-password');expect(f.el.querySelector<HTMLInputElement>('[name=confirmCreate]')?.checked).toBe(false)
  await act(async()=>{});expect(bodies).toHaveLength(1)
 }finally{await f.close();vi.unstubAllGlobals()}
})
