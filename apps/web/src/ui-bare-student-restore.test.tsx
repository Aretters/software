// @vitest-environment jsdom
import React,{act} from 'react'
import type {Root} from 'react-dom/client'
import {expect,test,vi} from 'vitest'

// 011 T012 (U2 table): a bare /student entry with a course session that cannot be verified restores the verified course activity.
const capture=vi.hoisted(()=>({root:undefined as Root|undefined}))
vi.mock('react-dom/client',async original=>{const actual=await original<typeof import('react-dom/client')>();return {...actual,createRoot:(...args:Parameters<typeof actual.createRoot>)=>{capture.root=actual.createRoot(...args);return capture.root}}})
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true

test('a bare /student entry with a verified course session restores the course activity inline',async()=>{
 const el=document.createElement('div');el.id='root';document.body.append(el)
 window.history.replaceState(null,'','/student')
 const calls:{method:string;url:string}[]=[]
 const fetch=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
  const path=String(url);calls.push({method:init?.method??'GET',url:path})
  if(path.endsWith('/student/session'))return Response.json({activityId:'a1',groupId:'g1',groupName:'甲組',courseId:'c1'})
  if(path.endsWith('/student/courses/c1'))return Response.json({course:{id:'c1',name:'自然課',code:'ABCDEFGHIJ'},role:'student',activities:[{activityId:'a1',name:'練習',activityCode:'123456',phase:'answer'}],leaderboard:null,myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'}})
  if(path.endsWith('/student/account'))return Response.json({uid:'student-sub',displayName:'學生',groups:[]})
  if(path.includes('/student/activities/a1/view'))return new Response(JSON.stringify({phase:'prepare',activityId:'a1',name:'練習',rulesVersion:'legacy',rulesEdition:1,profile:'base',mode:'scoring-priority',publicScoresEnabled:false,revision:1,viewerRole:'student',questions:[],groups:[],results:[],resolvedResults:[],submissions:[],units:[],activityRevision:1}),{status:200,headers:{'content-type':'application/json','X-Server-Time':String(Date.now())}})
  return new Response(JSON.stringify({code:'NOT_FOUND'}),{status:404,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 try{
  await act(async()=>{await import('./main')})
  await act(async()=>{await new Promise(r=>setTimeout(r,30))})
  expect(window.location.search).toBe('')
  expect(el.textContent).toContain('自然課 · 練習')
  expect(el.textContent).not.toContain('加入狀態已過期')
  expect(calls.filter(c=>c.method!=='GET')).toHaveLength(0)
 }finally{await act(async()=>capture.root?.unmount());el.remove();window.history.replaceState(null,'','/');vi.restoreAllMocks();vi.unstubAllGlobals()}
})
