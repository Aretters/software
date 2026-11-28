import {CourseWorkspace,CoursePanel} from './CourseWorkspace'
import type {Screen} from '../navigation/route'
import {StudentCourseSummary,ActivityScoreLabel,type CourseSummary} from './StudentCourseSummary'
import {useCallback,useEffect,useState,useRef,type FormEvent} from 'react'
import {get,post,del,errorMessage,ApiError} from '../api/request'
import {identityLogout,takeIdentityResult,type Role} from '../api/identity'
import {CodeCopy} from '../teacher/CodeCopy'
import {ConfirmDialog} from '../ConfirmDialog'

type TeacherHome={uid:string;displayName:string|null;admin:boolean;teacher:boolean;courses:{courseId:string;name:string;code:string;role:'owner'|'ta'}[]}
type StudentHome={uid:string;displayName:string|null;groups:{courseId:string;courseName:string;courseCode:string;groupId:string;groupName:string;membershipId:string}[]}
type Board={groupId:string;groupName:string;totalScore:number;rank:number}[]
type CourseDetail={course:{id:string;name:string;code:string};role:'owner'|'ta'|'student';activities:{activityId:string;name:string;activityCode:string;phase:string}[];leaderboard:Board|null;
  mySummary?:CourseSummary;myGroup?:{membershipId:string;groupId:string;groupName:string};groups?:{id:string;name:string;memberCount:number}[];staff?:{uid:string;displayName:string|null}[]}

const phaseText=(phase:string)=>phase==='answer'?'作答中':phase==='results'?'已結束':'準備中'

async function signInWithGoogle(role:Role){
  const {authorizationUrl}=await post<{authorizationUrl:string}>(`/${role}/identity/google/start`,{purpose:'login',returnTo:`/${role}?courses=1`})
  if(!/^https:\/\/accounts\.google\.com\//.test(authorizationUrl))throw new Error('登入網址不正確，請重新整理後再試')
  window.location.assign(authorizationUrl)
}

/** Course screens reached from the top menu (010): the account page is in the 帳號 menu, the course list is 我的課程. */
export const accountMenuLabels:Partial<Record<Screen,string>>={join:'加入小組','create-team':'建立小組','create-course':'新增課程',admin:'管理工具'}
export function accountMenu(role:Role,home?:{admin?:boolean;teacher?:boolean}):Screen[]{
  if(!home)return []
  return role==='student'?['join','create-team']:[...(home.teacher?['create-course' as const]:[]),...(home.admin?['admin' as const]:[])]
}

/** 008: Google accounts, courses and fixed course groups (OpenSpec parity). Teachers, assistants and administrators use /teacher?courses=1; students /student?courses=1. */
export function Courses({role,screen,courseId,onNavigate,onAccount}:{role:Role;screen?:Screen;courseId?:string;onNavigate?:(screen:Screen,courseId?:string)=>void;onAccount?:(role:Role,home?:{admin?:boolean;teacher?:boolean})=>void}){
  const homeRole=useRef(role)
  const currentRole=useRef(role);currentRole.current=role
  const pendingOperation=useRef(false)
  const ownerGeneration=useRef(0),navigationGeneration=useRef(0),courseCache=useRef(new Map<string,CourseDetail>()),inFlight=useRef(new Map<string,Promise<void>>())
  const homeRequest=useRef(0)
  const courseRequest=useRef(0)
  const invalidateCourse=()=>{ownerGeneration.current++;courseRequest.current++;courseCache.current.clear();inFlight.current.clear();setCourse(undefined)}
  const createDraft=useRef<Record<string,{name:string;requestId:string}>>({})
  const [home,setHome]=useState<TeacherHome|StudentHome>(),[signedOut,setSignedOut]=useState(false),[course,setCourse]=useState<CourseDetail>(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[confirmDelete,setConfirmDelete]=useState(false)
  const load=useCallback(async()=>{const generation=++homeRequest.current;try{const next=await get<TeacherHome|StudentHome>(`/${role}/account`);if(generation!==homeRequest.current||role!==currentRole.current)return;homeRole.current=role;setHome(next);setSignedOut(false)}catch(e){if(generation!==homeRequest.current||role!==currentRole.current)return;if(e instanceof ApiError&&e.status===401){invalidateCourse();setHome(undefined);setSignedOut(true)}else setError(errorMessage(e))}},[role])
  useEffect(()=>{const result=takeIdentityResult();if(result)(result.ok?setNotice:setError)(result.message);void load();return ()=>{homeRequest.current++}},[load])
  async function act(task:(valid:()=>boolean)=>Promise<unknown>,done?:string){if(pendingOperation.current)return;const owner=ownerGeneration.current,nav=navigationGeneration.current,actor=role;pendingOperation.current=true;setBusy(true);setError('');setNotice('');try{await task(()=>actor===currentRole.current&&owner===ownerGeneration.current);if(done&&actor===currentRole.current&&nav===navigationGeneration.current)setNotice(done)}catch(e){if(actor===currentRole.current&&owner===ownerGeneration.current)setError(errorMessage(e))}finally{pendingOperation.current=false;if(actor===currentRole.current)setBusy(false)}}
  const fetchCourse=async(courseId:string,refresh=false)=>{
    if(!refresh&&courseCache.current.has(courseId)){setCourse(courseCache.current.get(courseId));return}
    if(inFlight.current.has(courseId))return inFlight.current.get(courseId)
    const owner=ownerGeneration.current
    const request=(async()=>{
    const generation=++courseRequest.current
    try{
      const next=await get<CourseDetail>(`/${role}/courses/${courseId}`)
      if(generation!==courseRequest.current||role!==currentRole.current)return
      if(role==='student'&&next.mySummary&&(!next.myGroup||next.mySummary.groupId!==next.myGroup.groupId||next.mySummary.membershipId!==next.myGroup.membershipId))throw new Error('成績資料與目前小組不符，請重新載入課程')
      if(owner!==ownerGeneration.current)return
      courseCache.current.set(courseId,next);setCourse(next)
    }catch(e){
      if(generation!==courseRequest.current||role!==currentRole.current)return
      if(e instanceof ApiError&&(e.status===401||e.status===403||e.status===404)){invalidateCourse();if(e.status===401){setHome(undefined);setSignedOut(true)}}
      throw e
    }
    })()
    inFlight.current.set(courseId,request)
    try{await request}finally{if(inFlight.current.get(courseId)===request)inFlight.current.delete(courseId)}
  }
  useEffect(()=>{invalidateCourse();setHome(undefined);setSignedOut(false);setError('');return ()=>{courseRequest.current++}},[role])
  // Keep the top menu in step with sign-in, sign-out and teacher grants seen on this page.
  const reportAccount=useRef(onAccount);reportAccount.current=onAccount
  useEffect(()=>{if(signedOut)reportAccount.current?.(role);else if(home&&homeRole.current===role)reportAccount.current?.(role,home as TeacherHome)},[home,signedOut,role])
  const navigate=(next:Screen,id?:string)=>{navigationGeneration.current++;setError('');setNotice('');onNavigate?.(next,id)}
  const openCourse=async(id:string)=>{if(course?.course.id!==id)invalidateCourse();navigate('course',id);await fetchCourse(id)}
  useEffect(()=>{navigationGeneration.current++;if(courseId&&home&&course?.course.id!==courseId){if(course)invalidateCourse();void fetchCourse(courseId).catch(e=>{if(role===currentRole.current)setError(errorMessage(e))})}},[courseId,home?.uid])
  const refreshCourse=async()=>{if(course)await fetchCourse(course.course.id,true)}
  // Teaching pages run on the ordinary teacher session, issued from the verified Google account.
  const teacherSession=()=>post('/teacher/account/session',{})
  const goToActivity=(activityId:string)=>act(async valid=>{if(role==='teacher'){await teacherSession();if(!valid())return;window.location.assign(`/teacher?activity=${encodeURIComponent(activityId)}`)}else{await post(`/student/courses/activities/${activityId}/enter`,{});if(!valid())return;if(course)window.location.assign('/student?courses=1&screen=course-activity&courseId='+encodeURIComponent(course.course.id)+'&activity='+encodeURIComponent(activityId))}})
  const field=(form:HTMLFormElement,name:string)=>String(new FormData(form).get(name)??'').trim()

  if(signedOut)return <section><h2>{role==='teacher'?'老師與助教':'學生'}：Google 帳號</h2><p>{role==='teacher'?'管理員、授課老師與助教請用 Google 帳號登入，以管理課程、授予教師資格或協助批改。':'用 Google 帳號登入後，可以用課程代碼建立或加入課程小組，之後每場活動都以同一組參加。'}</p><button disabled={busy} onClick={()=>void act(()=>signInWithGoogle(role))}>用 Google 帳號登入</button>{error&&<p role="alert">{error}</p>}</section>
  if(!home||homeRole.current!==role)return <section><p role="status">正在載入帳號…</p>{error&&<p role="alert">{error}</p>}</section>
  const account=<div className="teaching-card"><h3>我的帳號資料</h3><p>{home.displayName??'Google 使用者'}</p><label>帳號 UID（指派教師或助教時提供）<input readOnly value={home.uid}/></label><CodeCopy code={home.uid} kind="uid"/><button className="secondary" disabled={busy} onClick={()=>void act(async valid=>{homeRequest.current++;invalidateCourse();await identityLogout(role);setHome(undefined);setSignedOut(true)})}>登出 Google</button></div>
  const board=(rows:Board)=>rows.length?<table><thead><tr><th>名次</th><th>組別</th><th>課程累計</th></tr></thead><tbody>{rows.map(r=><tr key={r.groupId}><td>{r.rank}</td><td>{r.groupName}</td><td>{r.totalScore}</td></tr>)}</tbody></table>:<p className="muted">尚無小組</p>

  const courseScreen=screen===undefined||['course','assistants','password','new-activity','leaderboard'].includes(screen)
  const courseContent=course&&(!courseId||course.course.id===courseId)?(()=>{
    const c=course.course,owner=course.role==='owner',scores=new Map(course.mySummary?.activities.map(score=>[score.activityId,score]))
    return <section key={c.id} hidden={!courseScreen} inert={!courseScreen}><button className="secondary" onClick={()=>{if(onNavigate)navigate('home');else{invalidateCourse();void load()}}}>← 我的課程</button><h2>{c.name}</h2>
      <p className="activity-code">課程代碼 <strong>{c.code}</strong></p><CodeCopy code={c.code} kind="course"/>
      {/* Deleting the course belongs to the course itself, not to 小組管理: owners find it beside the course code on every course tab. */}
      {owner&&<button type="button" className="secondary course-delete" disabled={busy} onClick={()=>setConfirmDelete(true)}>刪除課程</button>}
      {owner&&confirmDelete&&<ConfirmDialog title={`刪除課程「${c.name}」？`} message="將永久刪除課程中所有活動、小組、組籍、助教與成績，無法復原；Google 試算表內容不受影響。" busy={busy} error={error} onCancel={()=>setConfirmDelete(false)} onConfirm={()=>void act(async valid=>{await teacherSession();if(!valid())return;await del(`/teacher/courses/${c.id}`,{confirmed:true});if(!valid())return;setConfirmDelete(false);invalidateCourse();await load();if(onNavigate)navigate('home');setNotice('課程已刪除')})}/>}
      <nav className="course-destinations" aria-label="本課功能">{(['course',...(course.leaderboard?['leaderboard']:[]),...(owner?['new-activity','assistants','password']:[])] as Screen[]).map(next=><button key={next} className="secondary" aria-current={screen===next?'page':undefined} onClick={()=>navigate(next,c.id)}>{({course:'活動列表',leaderboard:'課程排行榜','new-activity':'建立活動',assistants:'助教管理',password:'小組管理'} as Partial<Record<Screen,string>>)[next]}</button>)}</nav>
      <CoursePanel screen="course" active={screen}>
      {course.myGroup&&<div className="teaching-card"><h3>我的小組：{course.myGroup.groupName}</h3><p className="muted">退出後之前交過的答案與分數仍留在原小組。</p><button className="secondary" disabled={busy} onClick={()=>{if(window.confirm(`確定退出「${c.name}」的「${course.myGroup!.groupName}」？之前的作答與分數會留在原小組。`))void act(async valid=>{courseRequest.current++;await post(`/student/courses/${c.id}/leave`,{membershipId:course.myGroup!.membershipId});if(!valid())return;invalidateCourse();await load()},'已退出小組，可用相同課程代碼加入正確的小組')}}>退出小組</button></div>}
      {role==='student'&&<div className="teaching-card"><h3>本組成績摘要</h3>{busy?<p role="status">正在載入成績…</p>:error?<p>無法更新成績，請重試。</p>:course.mySummary?<StudentCourseSummary summary={course.mySummary}/>:<p>成績摘要尚未載入，請更新成績。</p>}<button className="secondary" disabled={busy} onClick={()=>void act(refreshCourse)}>更新成績</button></div>}
      <div className="teaching-card"><h3>搶答活動</h3>{course.activities.length?<ul className="activity-list">{course.activities.map(a=><li key={a.activityId}><button className="secondary" disabled={busy} onClick={()=>void goToActivity(a.activityId)}>{a.name} · {phaseText(a.phase)} · {role==='student'?'進入活動':owner?'進入管理':'前往批改'}</button>{role==='student'&&!busy&&!error&&scores.get(a.activityId)&&<ActivityScoreLabel score={scores.get(a.activityId)!}/>}</li>)}</ul>:<p className="muted">尚無活動</p>}
        </div></CoursePanel><CoursePanel screen="new-activity" active={screen}>{owner&&<form onSubmit={e=>{e.preventDefault();const name=field(e.currentTarget,'name');if(!name||Array.from(name).length>80||/[\p{Cc}]/u.test(name))return setError('請輸入1至80字有效活動名稱');void act(async valid=>{
          const key='buzzer-course-create-'+home.uid+'-'+c.id;
          try{const saved=JSON.parse(sessionStorage.getItem(key)??'null');if(saved&&saved.name===name&&typeof saved.requestId==='string'&&Object.keys(saved).every(k=>['name','requestId'].includes(k)))createDraft.current[key]=saved}catch{setNotice('無法讀取建立草稿，請保持此頁開啟再試')}
          if(createDraft.current[key]?.name!==name)createDraft.current[key]={name,requestId:crypto.randomUUID()};
          try{sessionStorage.setItem(key,JSON.stringify(createDraft.current[key]))}catch{setNotice('無法保存草稿，請保持此頁開啟再試')}
          await teacherSession();if(!valid())return;const created=await post<{activityId:string}>(`/teacher/courses/${c.id}/activities`,createDraft.current[key]);if(!valid())return;
          delete createDraft.current[key];try{sessionStorage.removeItem(key)}catch{};
          window.location.assign(`/teacher?activity=${encodeURIComponent(created.activityId)}`)
        })}} noValidate><p>新活動使用新教室規則第2版</p><label>建立課程搶答活動<input name="name" maxLength={80} placeholder="例如：第一堂"/></label><button disabled={busy}>建立並前往設定</button></form>}</CoursePanel>
      <CoursePanel screen="leaderboard" active={screen}><div className="teaching-card"><h3>課程排行榜</h3>{course.leaderboard?<>{board(course.leaderboard)}<p className="muted">累加本課各場活動已公布的押注分與搶答分。</p></>:<p className="muted">教學帳號（教師、管理員或助教）不能以學生身分查看課程排行榜。</p>}</div>
      </CoursePanel>{owner&&<>
        <CoursePanel screen="assistants" active={screen}><div className="teaching-card"><h3>助教</h3>{course.staff?.length?<ul>{course.staff.map(s=><li key={s.uid}>{s.displayName??s.uid} <button className="secondary" disabled={busy} onClick={()=>void act(async valid=>{await del(`/teacher/courses/${c.id}/tas`,{uid:s.uid});if(!valid())return;await refreshCourse()},'已移除助教')}>移除</button></li>)}</ul>:<p className="muted">尚無助教</p>}
          <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,uid=field(form,'uid');void act(async valid=>{await post(`/teacher/courses/${c.id}/tas`,{uid});if(!valid())return;form.reset();await refreshCourse()},'已加入助教')}} noValidate><label>加入助教（對方先用 Google 登入，再提供帳號 UID）<input name="uid"/></label><button disabled={busy}>加入助教</button></form></div>
        </CoursePanel><CoursePanel screen="password" active={screen}><div className="teaching-card"><h3>小組與重設密碼</h3>{course.groups?.length?<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,groupId=field(form,'groupId'),password=String(new FormData(form).get('password')??'');if(Array.from(password).length<8)return setError('新密碼至少 8 個字元');void act(async valid=>{await post(`/teacher/courses/${c.id}/groups/${groupId}/password`,{password});if(!valid())return;form.reset()},'已重設小組密碼；既有成員不受影響，新組員需使用新密碼')}} noValidate><label>小組<select name="groupId">{course.groups.map(g=><option key={g.id} value={g.id}>{g.name}（{g.memberCount} 人）</option>)}</select></label><label>新密碼<input name="password" type="password" autoComplete="new-password"/></label><button disabled={busy}>重設小組密碼</button></form>:<p className="muted">尚無小組</p>}</div>
      </CoursePanel></>}
      {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</section>
  })():null

  if(role==='student'){
    const s=home as StudentHome
    const groupForm=(create:boolean)=><form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,courseCode=field(form,'courseCode'),groupName=field(form,'groupName'),password=String(new FormData(form).get('password')??'');if(!courseCode||!groupName||Array.from(password).length<8)return setError('請輸入課程代碼、組名及至少 8 個字元的密碼');void act(async valid=>{const joined=await post<{courseId:string}>('/student/courses/groups',{courseCode,groupName,password,create});if(!valid())return;form.reset();await load();await openCourse(joined.courseId)},create?'小組已建立':'已加入小組')}} noValidate><h3>{create?'建立小組（第一位組員）':'加入小組'}</h3><label>課程代碼<input name="courseCode" autoComplete="off"/></label><label>組名<input name="groupName" maxLength={40}/></label><label>小組密碼（至少 8 個字元）<input name="password" type="password" autoComplete={create?'new-password':'current-password'}/></label><button disabled={busy}>{create?'建立小組':'加入小組'}</button></form>
    return <section>{courseContent}<div hidden={Boolean(course&&courseScreen)} inert={Boolean(course&&courseScreen)}><h2>我的課程</h2><CoursePanel screen="account" active={screen}>{account}</CoursePanel>
      <CoursePanel screen="home" active={screen}><CourseWorkspace courses={s.groups.map(g=>({id:g.courseId,name:g.courseName,detail:g.groupName,code:g.courseCode}))} onOpen={id=>void act(()=>openCourse(id))} busy={busy}/></CoursePanel>
      <CoursePanel screen="join" active={screen}><div className="teaching-card">{groupForm(false)}</div></CoursePanel><CoursePanel screen="create-team" active={screen}><div className="teaching-card">{groupForm(true)}</div></CoursePanel>
      {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div></section>
  }
  const t=home as TeacherHome
  return <section>{courseContent}<div hidden={Boolean(course&&courseScreen)} inert={Boolean(course&&courseScreen)}><h2>我的課程</h2><CoursePanel screen="account" active={screen}>{account}</CoursePanel>
    <CoursePanel screen="admin" active={screen}>{t.admin&&<div className="teaching-card"><h3>管理工具：授予教師資格</h3><form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,uid=field(form,'uid');void act(async valid=>{await post('/teacher/account/grant-teacher',{uid});if(!valid())return;form.reset()},'已授予教師資格，對方重新整理即可建立課程')}} noValidate><label>老師的帳號 UID（對方先用 Google 登入一次）<input name="uid"/></label><button disabled={busy}>授予教師資格</button></form></div>}
    </CoursePanel><CoursePanel screen="home" active={screen}><CourseWorkspace courses={t.courses.map(c=>({id:c.courseId,name:c.name,code:c.code,detail:c.role==='owner'?'授課':'助教'}))} onOpen={id=>void act(()=>openCourse(id))} busy={busy}/></CoursePanel><CoursePanel screen="create-course" active={screen}><div className="teaching-card"><h3>新增課程</h3>{!t.teacher&&<p>這個帳號尚未取得教師資格；若你是助教，授課老師加入你之後課程會出現在這裡。</p>}
      {t.teacher&&<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,name=field(form,'name');if(!name)return setError('請輸入課程名稱');void act(async valid=>{const created=await post<{courseId:string}>('/teacher/courses',{name});if(!valid())return;form.reset();await load();await openCourse(created.courseId)},'課程已建立')}} noValidate><label>新增課程<input name="name" maxLength={80} placeholder="例如：自然科學"/></label><button disabled={busy}>新增課程</button></form>}</div></CoursePanel>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div></section>
}
