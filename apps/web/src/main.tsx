import { Courses } from './courses/Courses'
import {clearClassroomDrafts} from './api/draft-store'
import {PublicLeaderboard} from './results/PublicLeaderboard'
import {History} from './student/History'
import { createRoot } from 'react-dom/client'
import { Join } from './student/Join'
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

const container = document.getElementById('root')
if (!container) throw new Error('找不到網頁容器')
const studentPage = window.location.pathname === '/student'
const teacherPage = window.location.pathname === '/teacher'
const leaderboard=new URLSearchParams(window.location.search).get('leaderboard')
const validLeaderboard=leaderboard&&/^[\w-]{1,64}$/.test(leaderboard)?leaderboard:undefined
const rolePage = studentPage || teacherPage
const historyView = rolePage && new URLSearchParams(window.location.search).has('history')
const coursesView = rolePage && new URLSearchParams(window.location.search).has('courses')
const teacher = container.dataset.teacherUrl ?? '/teacher'
const student = container.dataset.studentUrl ?? '/student'
// 本機模式只在老師電腦開放老師端；雲端模式老師網址與目前頁面同源時開放（仍需登入）。
const teacherAvailable = ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname) ||
  new URL(teacher, window.location.href).origin === window.location.origin

createRoot(container).render(<>
  <header className="topbar">
    <div className="topbar-inner">
      <a className="brand" href="/"><span className="brand-mark"><Bolt /></span>課堂搶答系統</a>
      {rolePage && <a className="back-link" href="/">← 回首頁</a>}
    </div>
  </header>
  <main className={rolePage ? 'workspace' : 'landing'}>
    {rolePage ? <>
      <h1 className="page-title">{validLeaderboard?'公用成績':historyView?'歷史紀錄':coursesView?(studentPage?'學生：我的課程':'老師與助教：我的課程'):studentPage ? '學生端' : '老師端'}</h1>
      {!validLeaderboard&&<p className="page-links">{historyView||coursesView?<a href={studentPage?'/student':'/teacher'}>← 回到{studentPage?'作答':'活動管理'}</a>:<><a href={studentPage?'/student?courses=1':'/teacher?courses=1'}>Google 帳號與課程</a> <a href={studentPage?'/student?history=1':'/teacher?history=1'}>Google 歷史紀錄</a></>}</p>}
      {validLeaderboard?<PublicLeaderboard id={validLeaderboard} role={studentPage?'student':'teacher'}/>:historyView?<History role={studentPage?'student':'teacher'}/>:coursesView?<Courses role={studentPage?'student':'teacher'}/>:studentPage ? <Join /> : <Prepare />}
    </> : <Hub teacher={teacher} student={student} teacherAvailable={teacherAvailable} />}
  </main>
</>)
