import {useEffect,useRef,useState,type ReactNode} from 'react'
import {parseRoute,routeHref,type Work} from '../navigation/route'
export type TeacherWorkspaceProps={id:string;phase:'prepare'|'answer'|'results';assistant?:boolean;work?:Work;onWork?:(work:Work)=>void;settings?:ReactNode;questions?:ReactNode;monitor?:ReactNode;results?:ReactNode;tools?:ReactNode}
const labels:Record<Work,string>={settings:'活動設定',questions:'題目與計分',monitor:'作答與批改',results:'搶答結果',tools:'更多工具'}
export function legalWorks(phase:'prepare'|'answer'|'results',assistant=false):Work[]{
 if(assistant)return phase==='results'?['results','monitor']:['monitor']
 return phase==='prepare'?['settings','questions','monitor']:phase==='answer'?['monitor','tools']:['results','monitor','tools']
}
export function TeacherWorkspace(props:TeacherWorkspaceProps){
 const {id,phase,assistant=false,onWork}=props
 const allowed=legalWorks(phase,assistant),fallback=allowed[0]
 const [urlWork,setUrlWork]=useState(()=>parseRoute(window.location.pathname+window.location.search).work)
 const requested=props.work??urlWork,active=requested&&allowed.includes(requested)?requested:fallback
 const [visited,setVisited]=useState<Work[]>([]),heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{setVisited(old=>{const next=old.filter(w=>allowed.includes(w));return next.includes(active)&&next.length===old.length?old:[...new Set([...next,active])]})},[active,phase,assistant])
 useEffect(()=>{const pop=()=>setUrlWork(parseRoute(window.location.pathname+window.location.search).work);window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[])
 const choose=(work:Work)=>{if(onWork)onWork(work);else{const target=routeHref('/teacher'+window.location.search,{activity:id,work});window.history.pushState(null,'',target);window.dispatchEvent(new PopStateEvent('popstate'));setUrlWork(work)}}
 useEffect(()=>{heading.current?.focus()},[active])
 return <section className="teacher-workspace" aria-label="老師活動工作區"><nav className="work-nav" aria-label="活動工作區">{allowed.map(work=><button className="secondary" data-work={work} aria-current={active===work?'page':undefined} key={work} onClick={()=>choose(work)}>{labels[work]}</button>)}</nav><h2 ref={heading} tabIndex={-1}>{labels[active]}</h2>{requested&&!allowed.includes(requested)&&<p role="status">此階段或身分無法開啟指定工作區，已顯示可用畫面。</p>}{allowed.filter(w=>w===active||visited.includes(w)).map(work=><section key={work} data-work-panel={work} hidden={active!==work} inert={active!==work} aria-label={labels[work]}>{props[work]}</section>)}</section>
}
