import {useEffect,useState} from 'react'
import {ApiError,get} from '../api/request'
import {Join,type Joined} from './Join'
import {routeHref} from '../navigation/route'

type Detail={course:{id:string;name:string};role:string;myGroup?:{groupId:string};activities:{activityId:string;name:string}[]}
type Access={session:Joined;course?:Detail['course'];activityName?:string}

export async function validateActivity(courseId?:string,activityId?:string):Promise<Access|undefined>{
  const session=await get<Joined>('/student/session')
  if(!session.activityId||!session.groupId||!session.groupName||activityId&&session.activityId!==activityId)return
  if(session.courseId===null&&!courseId)return {session}
  if(!session.courseId||courseId&&session.courseId!==courseId)return
  const detail=await get<Detail>('/student/courses/'+encodeURIComponent(session.courseId))
  const activity=detail.activities.find(entry=>entry.activityId===session.activityId)
  if(detail.role!=='student'||detail.course.id!==session.courseId||detail.myGroup?.groupId!==session.groupId||!activity)return
  return {session,course:detail.course,activityName:activity.name}
}

export function CourseActivity({courseId,activityId,navigate,entry=false}:{courseId?:string;activityId?:string;entry?:boolean;navigate:(href:string,replace?:boolean)=>void}){
  const [access,setAccess]=useState<Access>(),[error,setError]=useState(false),[attempt,retry]=useState(0)
  const [denied,setDenied]=useState(false)
  useEffect(()=>{
    let current=true
    void validateActivity(courseId,activityId).then(result=>{
      if(current){if(result)setAccess(result);else setDenied(true)}
    }).catch(reason=>{
      if(!current)return
      if(reason instanceof ApiError&&[401,403,404].includes(reason.status))setDenied(true)
      else setError(true)
    })
    return ()=>{current=false}
  },[courseId,activityId,attempt])
  useEffect(()=>{if(denied&&entry&&!activityId&&!courseId)navigate('/student?courses=1',true)},[denied,entry,activityId,courseId,navigate])
  if(denied)return <section><p role="alert">無法確認活動或目前組籍，請返回我的課程重新選擇。</p><div className="denied-actions"><button onClick={()=>navigate('/student?courses=1',true)}>重新登入</button><button className="secondary" onClick={()=>navigate('/student?courses=1&screen=join',true)}>加入小組</button><button className="secondary" onClick={()=>navigate('/student?courses=1',true)}>返回我的課程</button></div></section>
  if(error)return <section><p role="alert">暫時無法驗證活動，請重試。</p><button onClick={()=>{setError(false);retry(value=>value+1)}}>重試</button><button onClick={()=>navigate('/student?courses=1')}>返回我的課程</button></section>
  if(!access)return <p role="status">正在驗證活動與組籍…</p>
  const course=access.course
  return <section>
    {course&&<><h2>{course.name} · {access.activityName}</h2><button className="secondary" onClick={()=>navigate(routeHref('/student?courses=1',{screen:'course',courseId:course.id}))}>返回同一課程</button></>}
    <Join verified={access.session} />
  </section>
}
