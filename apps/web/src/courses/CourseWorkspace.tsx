import type {ReactNode} from 'react'
import type {Screen} from '../navigation/route'
export function CourseWorkspace({courses,onOpen,busy}:{courses:{id:string;name:string;detail:string;code?:string}[];onOpen:(id:string)=>void;busy?:boolean}){
  return <div className="course-grid">{courses.length?courses.map(c=><article className="course-card" key={c.id}><p className="course-role">{c.detail}</p><h3>{c.name}</h3>{c.code&&<p>課程代碼：{c.code}</p>}<button disabled={busy} onClick={()=>onOpen(c.id)}>{c.name} · {c.detail} · 進入課程</button></article>):<p className="muted">還沒有課程</p>}</div>
}
/** Presentation only; kept mounted so same-owner form drafts survive screen changes. */
export function CoursePanel({screen,active,children}:{screen:Screen|Screen[];active?:Screen;children:ReactNode}){
  const show=active===undefined||(Array.isArray(screen)?screen.includes(active):screen===active)
  return <div hidden={!show} inert={!show} data-course-panel={Array.isArray(screen)?screen.join(' '):screen}>{children}</div>
}
