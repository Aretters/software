// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {Courses} from './courses/Courses'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true

const setValue=(input:HTMLInputElement,value:string)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))}

test('signed out: the course page offers Google sign-in only',async()=>{
  const el=document.createElement('div'),root=createRoot(el)
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({code:'ACCOUNT_LOGIN_REQUIRED',message:'請先用 Google 帳號登入'},{status:401})))
  try{await act(async()=>root.render(<Courses role="student"/>));expect(el.textContent).toContain('用 Google 帳號登入');expect(el.querySelector('form')).toBeNull()}
  finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})

test('an administrator grants teacher status by UID; the account UID is shown for copying',async()=>{
  const el=document.createElement('div'),root=createRoot(el),posts:{url:string;body:unknown}[]=[]
  vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{if(options?.method==='POST'){posts.push({url,body:JSON.parse(String(options.body))});return Response.json({granted:true})}return Response.json({uid:'sub-admin',displayName:'管理員',admin:true,teacher:false,courses:[]})}))
  try{
    await act(async()=>root.render(<Courses role="teacher"/>))
    expect((el.querySelector('input[readonly]') as HTMLInputElement).value).toBe('sub-admin')
    expect(el.textContent).toContain('授予教師資格')
    const form=[...el.querySelectorAll('form')].find(f=>f.textContent?.includes('老師的帳號 UID'))!
    await act(async()=>setValue(form.querySelector('input')!,' sub-teacher '))
    await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
    expect(posts).toEqual([{url:'/teacher/account/grant-teacher',body:{uid:'sub-teacher'}}])
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})

test('a student joins a course group with course code, group name and an 8+ character password',async()=>{
  const el=document.createElement('div'),root=createRoot(el),posts:{url:string;body:unknown}[]=[]
  vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{
    if(options?.method==='POST'){posts.push({url,body:JSON.parse(String(options.body))});return Response.json({courseId:'c1',groupId:'g1',groupName:'甲組',membershipId:'m1'})}
    if(url.endsWith('/student/courses/c1'))return Response.json({course:{id:'c1',name:'自然課',code:'ABCDEFGH23'},role:'student',myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[{activityId:'a1',name:'第一堂',activityCode:'123456',phase:'answer'}],leaderboard:[{groupId:'g1',groupName:'甲組',totalScore:7,rank:1}]})
    return Response.json({uid:'sub-s1',displayName:'學生',groups:[]})
  }))
  try{
    await act(async()=>root.render(<Courses role="student"/>))
    const form=[...el.querySelectorAll('form')].find(f=>f.textContent?.includes('加入小組'))!
    const [code,name,password]=[...form.querySelectorAll('input')] as HTMLInputElement[]
    await act(async()=>{setValue(code,'ABCDEFGH23');setValue(name,'甲組');setValue(password,'short')})
    await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
    expect(posts).toHaveLength(0)
    expect(el.textContent).toContain('至少 8 個字元')
    await act(async()=>setValue(password,'password-1'))
    await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
    expect(posts[0]).toEqual({url:'/student/courses/groups',body:{courseCode:'ABCDEFGH23',groupName:'甲組',password:'password-1',create:false}})
    expect(el.textContent).toContain('我的小組：甲組')
    expect(el.textContent).toContain('課程累計')
    expect(el.textContent).toContain('第一堂 · 作答中 · 進入活動')
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})

test('deleting a course uses the confirmation window; a teaching account sees no course leaderboard as a student (OpenSpec parity)',async()=>{
  const el=document.createElement('div'),root=createRoot(el),calls:{url:string;method:string;body:unknown}[]=[]
  document.body.append(el)
  const detail={course:{id:'c1',name:'自然課',code:'ABCDEFGH23'},role:'owner',activities:[],leaderboard:[],groups:[],staff:[]}
  vi.stubGlobal('fetch',vi.fn(async(url:string,options?:RequestInit)=>{
    if(options?.method&&options.method!=='GET'){calls.push({url,method:options.method,body:JSON.parse(String(options.body))});return Response.json({deleted:true})}
    if(url.endsWith('/teacher/courses/c1'))return Response.json(detail)
    return Response.json({uid:'sub-teacher',displayName:'老師',admin:false,teacher:true,courses:[{courseId:'c1',name:'自然課',code:'ABCDEFGH23',role:'owner'}]})
  }))
  try{
    await act(async()=>root.render(<Courses role="teacher"/>))
    await act(async()=>([...el.querySelectorAll('button')] as HTMLButtonElement[]).find(b=>b.textContent?.includes('自然課 · '))!.click())
    expect(el.textContent).not.toContain('輸入課程名稱確認')
    const open=()=>([...el.querySelectorAll('button')] as HTMLButtonElement[]).find(b=>b.textContent==='刪除課程')!
    await act(async()=>open().click())
    const dialog=el.querySelector('[role=alertdialog]')!
    expect(dialog.textContent).toContain('刪除課程「自然課」？')
    const [cancel]=[...dialog.querySelectorAll('button')] as HTMLButtonElement[]
    expect(document.activeElement).toBe(cancel)
    await act(async()=>cancel.click())
    expect(calls).toHaveLength(0)
    await act(async()=>open().click())
    await act(async()=>([...el.querySelectorAll('[role=alertdialog] button')] as HTMLButtonElement[])[1].click())
    expect(calls.map(c=>[c.method,c.url])).toEqual([['POST','/teacher/account/session'],['DELETE','/teacher/courses/c1']])
    expect(calls[1].body).toEqual({confirmed:true})
    expect(el.textContent).toContain('課程已刪除')
  }finally{await act(async()=>root.unmount());el.remove();vi.unstubAllGlobals()}
  const el2=document.createElement('div'),root2=createRoot(el2)
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('/student/courses/c1')
    ?Response.json({course:{id:'c1',name:'自然課',code:'ABCDEFGH23'},role:'student',myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[],leaderboard:null})
    :Response.json({uid:'sub-ta',displayName:'助教',groups:[{courseId:'c1',courseName:'自然課',courseCode:'ABCDEFGH23',groupId:'g1',groupName:'甲組',membershipId:'m1'}]})))
  try{
    await act(async()=>root2.render(<Courses role="student"/>))
    await act(async()=>([...el2.querySelectorAll('button')] as HTMLButtonElement[]).find(b=>b.textContent?.includes('自然課 · 甲組'))!.click())
    expect(el2.textContent).toContain('教學帳號（教師、管理員或助教）不能以學生身分查看課程排行榜')
    expect(el2.querySelector('table')).toBeNull()
  }finally{await act(async()=>root2.unmount());vi.unstubAllGlobals()}
})
