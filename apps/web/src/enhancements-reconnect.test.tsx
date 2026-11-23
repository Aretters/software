// @vitest-environment jsdom
import React from 'react'
import {test,expect,vi,afterEach} from 'vitest'
import {dom,submit,input} from '../../../tests/fixtures/enhancements/dom'
import {QuestionAnswer} from './student/QuestionAnswer'
import {draftKey,saveDraft} from './api/draft-store'
import type {View} from './api/useActivityView'

const questions=[{questionNo:'1（1）',unitId:'1',ordinal:0,kind:'short',content:'第一小題',revision:0,options:[]},{questionNo:'1（2）',unitId:'1',ordinal:1,kind:'short',content:'第二小題',revision:0,options:[]},{questionNo:'2',unitId:'2',ordinal:2,kind:'short',content:'第二題',revision:0,options:[]}]
const unit=(id:string,status='open')=>({id,kind:id==='1'?'group':'single',ordinal:Number(id),status,revision:1,openedAt:0,priorityUntil:0,eligible:true,questionNos:questions.filter(q=>q.unitId===id).map(q=>q.questionNo)})
const base:View={phase:'answer',mode:'scoring-priority',rulesVersion:'classroom-v1',openingMode:'all',questions:questions.map(q=>q.questionNo),submissions:[],units:[unit('1'),unit('2')]} as View
const key=(group='g',generation='gen',unitId='1',def='1（1）:0|1（2）:0')=>draftKey('act',group,generation,unitId,def)
const full={version:1 as const,requestId:'00000000-0000-4000-8000-0000000000aa',answers:{'1（1）':{answerText:'甲',wager:1},'1（2）':{answerText:'乙',wager:0}}}
const settle=()=>new Promise(r=>setTimeout(r,0))
afterEach(()=>{vi.unstubAllGlobals();sessionStorage.clear()})

function server(options:{post?:()=>Promise<Response>;view?:()=>View}={}){
 const posts:Record<string,unknown>[]=[]
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  if(init?.method==='POST'){posts.push(JSON.parse(String(init.body)));return options.post?options.post():Response.json({accepted:true})}
  if(url.endsWith('/view'))return Response.json(options.view?options.view():base)
  return Response.json({items:questions,nextCursor:null})
 }))
 return posts
}

test('a half-filled group restores each child and wager after reload without sending or filling the missing wager',async()=>{
 saveDraft(sessionStorage,key(),{...full,answers:{'1（1）':{answerText:'只寫一半',wager:2}}})
 const posts=server(),f=dom()
 try{
  await f.render(<QuestionAnswer id="act" view={base} groupId="g" generation="gen"/>);await settle()
  const [first,second]=Array.from(f.el.querySelectorAll('textarea'))
  expect(first.value).toBe('只寫一半');expect(second.value).toBe('')
  expect(Array.from(f.el.querySelectorAll('select')).map(s=>s.value).slice(-2)).toEqual(['2',''])
  await submit(f.el.querySelector('form')!)
  expect(posts).toHaveLength(0);expect(f.el.textContent).toContain('請填完每小題')
 }finally{await f.close()}
})

test('lost response: the retry reconciles first and never sends twice once the server shows the answers',async()=>{
 saveDraft(sessionStorage,key(),full)
 let accepted=false
 const posts=server({post:async()=>{accepted=true;throw new TypeError('Failed to fetch')},view:()=>accepted?{...base,submissions:[{questionNo:'1（1）',answerText:'甲'},{questionNo:'1（2）',answerText:'乙'}]} as View:base})
 const f=dom()
 try{
  await f.render(<QuestionAnswer id="act" view={base} groupId="g" generation="gen"/>);await settle()
  await submit(f.el.querySelector('form')!)
  expect(posts).toHaveLength(1);expect(f.el.textContent).toContain('答案仍保留')
  expect(sessionStorage.getItem(key())).not.toBeNull()
  await submit(f.el.querySelector('form')!)
  expect(posts).toHaveLength(1);expect(f.el.textContent).toContain('已完成對帳')
  expect(sessionStorage.getItem(key())).toBeNull()
 }finally{await f.close()}
})

test('offline then online: the unchanged draft retries with the same request id, so the server can deduplicate',async()=>{
 saveDraft(sessionStorage,key(),full)
 let online=false
 const posts=server({post:async()=>{if(!online)throw new TypeError('Failed to fetch');return Response.json({accepted:true})}})
 const f=dom()
 try{
  await f.render(<QuestionAnswer id="act" view={base} groupId="g" generation="gen"/>);await settle()
  await submit(f.el.querySelector('form')!);online=true
  await submit(f.el.querySelector('form')!)
  expect(posts.map(p=>p.requestId)).toEqual([full.requestId,full.requestId])
  expect(f.el.textContent).toContain('整份題組已送出')
 }finally{await f.close()}
})

test('another device of the same group already submitted: the page locks and drops the draft instead of overwriting',async()=>{
 saveDraft(sessionStorage,key(),full)
 const done={...base,submissions:[{questionNo:'1（1）',answerText:'另一端'},{questionNo:'1（2）',answerText:'另一端'}]} as View
 const posts=server({view:()=>done}),f=dom()
 try{
  await f.render(<QuestionAnswer id="act" view={done} groupId="g" generation="gen"/>);await settle()
  expect(f.el.textContent).toContain('本組已提交第1題');expect(f.el.querySelector('form')).toBeNull()
  expect(sessionStorage.getItem(key())).toBeNull();expect(posts).toHaveLength(0)
 }finally{await f.close()}
})

test('another group, another login generation or another unit never sees this draft; an expired activity cannot send it',async()=>{
 saveDraft(sessionStorage,key(),full)
 server()
 for(const [group,generation] of [['other','gen'],['g','new-login']]){
  const f=dom()
  try{
   await f.render(<QuestionAnswer id="act" view={base} groupId={group} generation={generation}/>);await settle()
   expect(Array.from(f.el.querySelectorAll('textarea')).map(t=>t.value)).toEqual(['',''])
  }finally{await f.close()}
 }
 // In all mode, switching to unit 2 shows its own empty answer and keeps unit 1's draft untouched.
 const f=dom()
 try{
  await f.render(<QuestionAnswer id="act" view={base} groupId="g" generation="gen"/>);await settle()
  const picker=f.el.querySelector('select')!
  picker.value='2';picker.dispatchEvent(new Event('change',{bubbles:true}));await settle()
  expect(Array.from(f.el.querySelectorAll('textarea')).map(t=>t.value)).toEqual([''])
  await input(f.el.querySelector('textarea')!,'第二題答案')
  expect(JSON.parse(sessionStorage.getItem(key())!).answers['1（1）'].answerText).toBe('甲')
 }finally{await f.close()}
 const expired=dom()
 try{
  await expired.render(<QuestionAnswer id="act" view={{...base,deadlineAt:1}} groupId="g" generation="gen"/>);await settle()
  expect(expired.el.querySelector<HTMLButtonElement>('form button')!.disabled).toBe(true)
 }finally{await expired.close()}
})
