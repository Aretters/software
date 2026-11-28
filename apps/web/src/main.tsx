import {useState,useEffect,useRef} from 'react'
import {parseRoute,routeHref} from './navigation/route'
import {WorkspaceShell} from './navigation/WorkspaceShell'
import { Courses, accountMenu, accountMenuLabels } from './courses/Courses'
import type {Role} from './api/identity'
import type {Screen} from './navigation/route'
import {clearClassroomDrafts} from './api/draft-store'
import {PublicLeaderboard} from './results/PublicLeaderboard'
import {History} from './student/History'
import { createRoot } from 'react-dom/client'
import { Join } from './student/Join'
import {CourseActivity} from './student/CourseActivity'
import { Prepare } from './teacher/Prepare'
import './style.css'

function Bolt() {
  return <span className="bolt" aria-hidden="true" />
}

function Hub({ teacher, student, teacherAvailable }: { teacher: string; student: string; teacherAvailable: boolean }) {
  return <>
    <section className="hero" aria-labelledby="headline">
      <div className="hero-copy">
        <h1 id="headline">課堂搶答<br />現在開始<span>。</span></h1>
        <p>選擇你的身分，建立活動或加入小組。</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="orbit orbit-outer" />
        <div className="orbit orbit-inner" />
        <div className="art-tile"><Bolt /></div>
        <i /><b />
      </div>
    </section>
    <nav className="roles" aria-label="選擇身分">
      <a className="role-card student-card" href={student} onClick={()=>{try{clearClassroomDrafts(sessionStorage)}catch{}}}>
        <span className="role-icon role-student" aria-hidden="true" />
        <span className="role-content"><strong>我是學生</strong><span>輸入活動代碼與組名，加入搶答。</span></span>
        <span className="role-arrow" aria-hidden="true">↗</span>
      </a>
      {teacherAvailable ? <a className="role-card teacher-card" href={teacher} onClick={()=>{try{clearClassroomDrafts(sessionStorage)}catch{}}}>
        <span className="role-icon role-teacher" aria-hidden="true" />
        <span className="role-content"><strong>我是老師</strong><span>登入、建立活動並查看搶答結果。</span></span>
        <span className="role-arrow" aria-hidden="true">↗</span>
      </a> : <div className="role-card teacher-card role-unavailable">
        <span className="role-icon role-teacher" aria-hidden="true" />
        <span className="role-content"><strong>我是老師</strong><span>請在啟動活動服務的電腦上開啟老師端。</span></span>
      </div>}
    </nav>
  </>
}

// Leave warning (010): remember each edited field's value from before the first edit. A field only counts as unsent
// while it still differs from that value, so a form that was sent and cleared (or typed back) no longer warns.
const fieldValue=(field:Element)=>field instanceof HTMLInputElement&&['checkbox','radio'].includes(field.type)?String(field.checked):(field as HTMLInputElement).value
function track(edits:Map<Element,string>,target:EventTarget){
  if(!(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement||target instanceof HTMLSelectElement)||edits.has(target))return
  if(target instanceof HTMLInputElement&&(target.readOnly||['button','submit','reset','hidden','file'].includes(target.type)))return
  // Runs before React re-renders, so the default still holds the value from before this edit.
  const before=target instanceof HTMLSelectElement?([...target.options].find(o=>o.defaultSelected)??target.options[0])?.value??''
    :target instanceof HTMLInputElement&&['checkbox','radio'].includes(target.type)?String(target.defaultChecked):target.defaultValue
  edits.set(target,before)
}
function unsent(edits:Map<Element,string>){
  for(const [field,before] of edits){if(!field.isConnected)edits.delete(field);else if(fieldValue(field)!==before)return true}
  return false
}

const menuKey='buzzer-account-menu'
function readMenu():{role:Role;screens:Screen[]}|undefined{
  try{
    const saved=JSON.parse(sessionStorage.getItem(menuKey)??'null')
    if(!saved||!['teacher','student'].includes(saved.role)||!Array.isArray(saved.screens))return
    const allowed=accountMenu(saved.role,{teacher:true,admin:true})
    return {role:saved.role,screens:saved.screens.filter((screen:unknown):screen is Screen=>allowed.includes(screen as Screen))}
  }catch{return}
}

const container = document.getElementById('root')
if (!container) throw new Error('找不到網頁容器')
const teacher = container.dataset.teacherUrl ?? '/teacher'
const student = container.dataset.studentUrl ?? '/student'
const teacherAvailable = ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname) || new URL(teacher,window.location.href).origin===window.location.origin
function App(){
  const [href,setHref]=useState(()=>window.location.pathname+window.location.search)
  const route=parseRoute(href),edits=useRef(new Map<Element,string>()),last=useRef(href)
  const leaving=(target:string)=>{const old=parseRoute(last.current),next=parseRoute(target);return old.activityId!==next.activityId||old.view!==next.view||old.role!==next.role||Boolean(old.courseId&&next.courseId&&old.courseId!==next.courseId)}
  const approve=(target:string)=>{if(!leaving(target))return true;if(unsent(edits.current)&&!window.confirm('有尚未送出的內容。確定離開目前畫面？'))return false;edits.current.clear();return true}
  const change=(target:string,replace=false)=>{
    if(!approve(target))return
    window.history[replace?'replaceState':'pushState'](null,'',target);last.current=target;setHref(target)
  }
  useEffect(()=>{
    const before=(event:Event)=>{const target=(event as CustomEvent<string>).detail;if(typeof target==='string'&&!approve(target))event.preventDefault()}
    const pop=(event:Event)=>{const target=window.location.pathname+window.location.search;if(!approve(target)){event.stopImmediatePropagation();window.history.pushState(null,'',last.current);return}last.current=target;setHref(target)}
    window.addEventListener('workspace-before-navigation',before);window.addEventListener('popstate',pop,true);window.addEventListener('workspace-location',pop)
    return()=>{window.removeEventListener('workspace-before-navigation',before);window.removeEventListener('popstate',pop,true);window.removeEventListener('workspace-location',pop)}
  },[])
  useEffect(()=>{if(route.error&&href!==route.safeHref){window.history.replaceState(null,'',route.safeHref)}},[href,route.error])
  // Course actions (新增課程, 管理工具, 加入小組, 建立小組) live in the top menu. They follow the account that 我的課程
  // already loads, so navigation adds no account query of its own (010 FR-011); they appear once 我的課程 has been opened.
  // Opening an activity reloads the page, so the menu is also kept for this tab in sessionStorage.
  const [menu,setMenu]=useState<{role:Role;screens:Screen[]}|undefined>(readMenu)
  const updateMenu=(role:Role,home?:{admin?:boolean;teacher?:boolean})=>{const next={role,screens:accountMenu(role,home)};setMenu(next);try{sessionStorage.setItem(menuKey,JSON.stringify(next))}catch{/* Storage may be unavailable. */}}
  const role=route.role,studentPage=role==='student'
  const title=route.view==='history'?'歷史紀錄':route.view==='courses'?'我的課程':studentPage?'學生端':'老師端'
  const content=!role?<Hub teacher={teacher} student={student} teacherAvailable={teacherAvailable}/>:route.view==='public'?<PublicLeaderboard id={route.leaderboardId!} role={role}/>:route.view==='history'?<History role={role}/>:studentPage&&route.screen==='activity-code'?<Join standalone/>:studentPage&&route.screen==='course-activity'?<CourseActivity key={href} courseId={route.courseId} activityId={route.activityId} navigate={change}/>:route.view==='courses'?<Courses key={role} role={role} screen={route.screen} courseId={route.courseId} onAccount={updateMenu} onNavigate={(screen,courseId)=>change(routeHref(`/${role}?courses=1`,{screen,courseId}))}/>:studentPage?<CourseActivity entry key={href} courseId={route.courseId} activityId={route.activityId} navigate={change}/>:<Prepare/>
  if(route.view==='public')return <main className="workspace"><h1>公用成績</h1>{content}</main>
  return <><header className="topbar"><div className="topbar-inner"><a className="brand" href="/" onClick={e=>{e.preventDefault();change('/')}}><span className="brand-mark"><Bolt/></span>課堂搶答系統</a></div></header><main className={role?'workspace':'landing'} onChangeCapture={e=>track(edits.current,e.target)}>
    {role?<WorkspaceShell title={title} current={route.view==='courses'?route.screen:route.view} onNavigate={change} account={{id:'account',label:'我的帳號',href:`/${role}?courses=1&screen=account`}} items={[{id:'landing',label:'首頁',href:'/'},{id:'home',label:'我的課程',href:`/${role}?courses=1`},...(menu?.role===role?menu.screens:[]).map(screen=>({id:screen,label:accountMenuLabels[screen]!,href:`/${role}?courses=1&screen=${screen}`})),{id:'history',label:'歷史紀錄',href:`/${role}?history=1`}]}>{route.error&&<p role="alert">{route.error}</p>}{content}{studentPage&&route.view==='courses'&&route.screen==='home'&&<p><a href="/student?courses=1&screen=activity-code" onClick={e=>{e.preventDefault();change('/student?courses=1&screen=activity-code')}}>使用活動代碼加入</a></p>}</WorkspaceShell>:content}
  </main></>
}
createRoot(container).render(<App/>)
