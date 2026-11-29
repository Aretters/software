// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterAll,expect,test,vi} from 'vitest'
import {mkdir,writeFile} from 'node:fs/promises'
import {productRevision,scenarioIds,type Counts,type ScenarioTrace} from '../../../tests/fixtures/ui-alignment-trace'
import {Prepare} from './teacher/Prepare'
import {Join} from './student/Join'
import {Courses} from './courses/Courses'
import {legalWorks} from './teacher/TeacherWorkspace'
import type {View} from './api/useActivityView'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
const evidence:ScenarioTrace[]=[]
async function trace(id:string,switching:boolean){
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-27T00:00:00Z'));vi.spyOn(Math,'random').mockReturnValue(.5)
 const course=id==='student-course',student=id.startsWith('student'),phase=(id.split('-')[1]==='course'?'answer':id.split('-')[1]) as View['phase'],assistant=id.startsWith('ta')
 window.history.replaceState(null,'',student?'/student':'/teacher?activity=a1');sessionStorage.clear()
 let measuring=false,active=0,maxActive=0,seenView=false,etag=true
 const counts:Counts={view:0,panel:0,course:0,other:0,writes:0}
 const view:View={phase,questions:['1'],results:[],groups:[],submissions:[],mode:'scoring-priority',profile:'extended',rulesVersion:'classroom-v1',rulesEdition:2,viewerRole:assistant?'assistant':'owner',activityRevision:0,resultRevision:0,publicVersion:0,openingMode:'all',publicScoresEnabled:false,units:[],rounds:[]}
 const fetch=vi.fn(async(url:string,options?:RequestInit)=>{
  const path=String(url),method=options?.method??'GET'
  const category=method!=='GET'?'writes':path.endsWith('/view')?'view':/\/courses\//.test(path)?'course':/\/(questions|rules|progress|grading-batches|previous-score-sources|ranking|report|replay)(\?|$)/.test(path)?'panel':'other'
  if(measuring)counts[category]++
  if(path.endsWith('/view')){active++;maxActive=Math.max(maxActive,active);if(seenView&&new Headers(options?.headers).get('If-None-Match')!=='"fixed"')etag=false;const body=seenView?null:view;seenView=true;active--;return new Response(body===null?null:JSON.stringify(body),{status:body===null?304:200,headers:{etag:'"fixed"','content-type':'application/json'}})}
  let body:unknown={items:[],nextCursor:null,rows:[],events:[]}
  if(path==='/teacher/session')body={teacher:{id:'t1',displayName:'老師',username:'teacher'}}
  else if(path==='/student/session')body={activityId:'a1',groupId:'g1',groupName:'甲組',localGeneration:'fixed'}
  else if(path==='/teacher/activities')body={activities:[{activityId:'a1',activityCode:'123456',name:'測試活動',phase}]}
  else if(path.endsWith('/google/status'))body={serviceAccount:true,email:null}
  else if(path.endsWith('/rules'))body={revision:0,openingMode:'all',priorityPolicy:'none',groupMappings:[],publicScoresEnabled:false,liveSheetEnabled:false}
  else if(path.includes('/progress'))body={selectedQuestion:'1',groupCount:0,submittedGroupCount:0,answers:[]}
  else if(path.endsWith('/display-status'))body={enabled:false}
  else if(path.endsWith('/account'))body={uid:'s1',groups:[{courseId:'c1',courseName:'自然課',courseCode:'ABCDEFGH23',groupId:'g1',groupName:'甲組',membershipId:'m1'}]}
  else if(path.endsWith('/courses/c1'))body={course:{id:'c1',name:'自然課',code:'ABCDEFGH23'},role:'student',myGroup:{groupId:'g1',groupName:'甲組',membershipId:'m1'},activities:[],leaderboard:[]}
  return Response.json(body)
 });vi.stubGlobal('fetch',fetch)
 const el=document.createElement('div'),root=createRoot(el)
 const renderCourse=(screen:'account'|'course'|'leaderboard')=>root.render(<Courses role="student" screen={screen} courseId="c1"/>)
 const flush=async()=>{await act(async()=>{for(let i=0;i<20;i++)await Promise.resolve()})}
 try{
  await act(async()=>root.render(course?<Courses role="student" screen="course" courseId="c1"/>:student?<Join/>:<Prepare/>));await flush()
  const panels=student?[]:legalWorks(phase,assistant)
  for(const panel of panels){await act(async()=>el.querySelector<HTMLButtonElement>(`[data-work="${panel}"]`)!.click());await flush()}
  if(course){for(const screen of ['account','course','leaderboard'] as const){await act(async()=>renderCourse(screen));await flush()}}
  measuring=true
  for(let step=0;step<10;step++){
   await act(async()=>vi.advanceTimersByTimeAsync(3000))
   if(switching){if(course)await act(async()=>renderCourse((['account','course','leaderboard'] as const)[step%3]));else if(!student)await act(async()=>el.querySelector<HTMLButtonElement>(`[data-work="${panels[step%panels.length]}"]`)!.click())}
   await flush()
  }
  expect(el.querySelector('[role="alert"]')).toBeNull()
  return {counts,maxActive,etag}
 }finally{await act(async()=>root.unmount());vi.unstubAllGlobals();vi.restoreAllMocks();vi.useRealTimers();window.history.replaceState(null,'','/')}
}
for(const id of scenarioIds)test(`010 fixed-revision paired trace ${id}`,async()=>{
 const B=await trace(id,false),N=await trace(id,true)
 expect(N.counts).toEqual(B.counts);expect(N.counts.writes).toBe(0);expect(N.counts.panel).toBe(0);expect(N.maxActive).toBeLessThanOrEqual(1);expect(N.etag).toBe(true)
 evidence.push({id,B:B.counts,N:N.counts,maxViewInFlight:N.maxActive,etagPreserved:N.etag,passed:true})
})
afterAll(async()=>{if(evidence.length!==8)return;await mkdir('test-results/ui-alignment',{recursive:true});await writeFile('test-results/ui-alignment/trace.json',JSON.stringify({schemaVersion:1,feature:'010',fixtureId:'ui010-v1',appRevision:await productRevision(),scenarios:evidence,passed:true},null,2))})

// 011 T015: the course and activity navigation trace. Moving between My Courses, the course and its activity list is
// reads only; the single write is the explicit activity entry. The evidence is written separately from the 010 trace.
const navigationEvidence:{steps:Record<string,number>;writes:string[];passed:boolean}[]=[]
test('011 course and activity navigation is reads only until the explicit activity entry',async()=>{
 const calls:string[]=[]
 const detail={course:{id:'c1',name:'自然課',code:'ABCDEFGHIJ'},role:'student',leaderboard:null,myGroup:{membershipId:'m1',groupId:'g1',groupName:'甲組'},activities:[{activityId:'a1',name:'練習',activityCode:'123456',phase:'answer'}]}
 const fetch=vi.fn(async(url:string,init?:RequestInit)=>{
  calls.push(`${init?.method??'GET'} ${url}`)
  if(url.endsWith('/student/account'))return Response.json({uid:'s1',displayName:'甲',groups:[{courseId:'c1',courseName:'自然課',courseCode:'ABCDEFGHIJ',groupId:'g1',groupName:'甲組',membershipId:'m1'}]})
  if(url.endsWith('/student/courses/c1'))return Response.json(detail)
  if(url.includes('/student/courses/activities/a1/enter'))return Response.json({})
  return new Response(JSON.stringify({code:'NOT_FOUND'}),{status:404,headers:{'content-type':'application/json'}})
 })
 vi.stubGlobal('fetch',fetch)
 const el=document.createElement('div');const root=createRoot(el)
 const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,30))})
 try{
  await act(async()=>root.render(<Courses role="student" screen="home" onNavigate={()=>{}}/>));await settle()
  const home=calls.length
  await act(async()=>root.render(<Courses role="student" screen="course" courseId="c1" onNavigate={()=>{}}/>));await settle()
  const course=calls.length-home
  expect(calls.filter(c=>!c.startsWith('GET'))).toHaveLength(0)
  const enter=[...el.querySelectorAll('button')].find(b=>b.textContent?.startsWith('練習')) as HTMLButtonElement
  expect(enter).toBeTruthy()
  await act(async()=>enter.click());await settle()
  const writes=calls.filter(c=>!c.startsWith('GET'))
  expect(writes).toEqual(['POST /student/courses/activities/a1/enter'])
  navigationEvidence.push({steps:{home,course},writes,passed:true})
 }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
afterAll(async()=>{if(navigationEvidence.length!==1)return;await mkdir('test-results/course-activity',{recursive:true});await writeFile('test-results/course-activity/trace.json',JSON.stringify({schemaVersion:1,feature:'011',appRevision:await productRevision(),...navigationEvidence[0]},null,2))})
