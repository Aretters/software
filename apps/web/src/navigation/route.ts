export const screens=['home','account','join','create-team','create-course','course','course-activity','activity-code','assistants','password','leaderboard','admin','new-activity'] as const
export const works=['settings','questions','monitor','results','tools'] as const
export type Screen=typeof screens[number]
export type Work=typeof works[number]
export type Route={role?:'teacher'|'student';view:'landing'|'public'|'history'|'courses'|'activity';screen:Screen;work?:Work;source:'manual'|'sheet';activityId?:string;courseId?:string;leaderboardId?:string;error?:string;safeHref:string}
const origin='https://workspace.invalid'
const id=/^[\w-]{1,64}$/
export function parseRoute(href:string):Route{
  const url=new URL(href,origin),q=url.searchParams
  const role=url.pathname==='/teacher'?'teacher':url.pathname==='/student'?'student':undefined
  const base:Route={role,view:role?'activity':'landing',screen:'home',source:'manual',safeHref:role?`/${role}`:'/'}
  if(!role)return base
  const board=q.get('leaderboard')
  if(board&&id.test(board))return {...base,view:'public',leaderboardId:board}
  if(q.has('history'))return {...base,view:'history'}
  const courseView=q.has('courses')
  base.view=courseView?'courses':'activity'
  base.safeHref=`/${role}${courseView||role==='student'?'?courses=1':''}`
  const screen=q.get('screen'),work=q.get('work'),courseId=q.get('courseId'),activityId=q.get('activity'),source=q.get('source')
  const invalid=['screen','work','courseId','source','activity'].some(k=>q.getAll(k).length>1)||
    screen!==null&&!screens.includes(screen as Screen)||work!==null&&!works.includes(work as Work)||
    courseId!==null&&!id.test(courseId)||activityId!==null&&!id.test(activityId)||
    source!==null&&source!=='manual'&&source!=='sheet'||
    screen!==null&&['course','course-activity','assistants','password','new-activity'].includes(screen)&&!courseId||
    screen==='course-activity'&&(role!=='student'||!activityId)||screen==='activity-code'&&role!=='student'
  if(invalid)return {...base,error:'目的地無效，已返回安全入口，請重新選擇。'}
  return {...base,screen:courseView?(screen as Screen??'home'):'home',work:role==='teacher'&&!courseView?work as Work??undefined:undefined,courseId:courseId??undefined,activityId:activityId??undefined,source:source==='sheet'?'sheet':'manual'}
}
export function routeHref(href:string,patch:Record<string,string|undefined>):string{
  const url=new URL(href,origin)
  if(url.origin!==origin)throw new Error('目的地必須是站內頁面')
  for(const [key,value]of Object.entries(patch)){if(value===undefined)url.searchParams.delete(key);else url.searchParams.set(key,value)}
  const target=url.pathname+url.search
  if(parseRoute(target).error)throw new Error('目的地無效，請重新選擇')
  return target
}
export function safeReturnTarget(href:string,role:'teacher'|'student'):string|undefined{
  if(!href.startsWith(`/${role}`)||href.startsWith('//'))return
  try{
    const url=new URL(href,origin),route=parseRoute(href)
    const allowed=['courses','history','activity','leaderboard','screen','work','source','courseId']
    if(url.origin!==origin||route.role!==role||route.error||[...url.searchParams.keys()].some(k=>!allowed.includes(k))||url.hash)return
    return url.pathname+url.search
  }catch{return}
}
