import type {ReactNode} from 'react'
export function StudentWorkspace({groupName,phase,controls,children,score,tools}:{groupName:string;phase?:'prepare'|'answer'|'results';controls?:ReactNode;children:ReactNode;score?:ReactNode;tools?:ReactNode}){
 const status=phase==='prepare'?'等待老師開始活動':phase==='answer'?'作答中':phase==='results'?'活動已結束':'正在確認活動狀態'
 return <section className="student-workspace" aria-label="本組活動"><header className="student-summary"><p className="eyebrow">我的活動</p><h2>{groupName}</h2><p role="status">{status}</p>{controls}</header><section className="student-answer-region" aria-label={phase==='results'?'本組成果':'題目與作答'}>{children}</section>{score&&<section aria-label="已公布本組成績">{score}</section>}{tools&&<section className="student-tools" aria-label="活動工具">{tools}</section>}</section>
}
