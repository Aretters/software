import {useEffect,useRef,useState} from 'react'
import {errorMessage,ApiError} from '../api/request'
import {historyDetail,historyPage,identityLogout,identityMe,startGoogleIdentity,takeIdentityResult,unlinkMembership,type HistoryItem,type Role} from '../api/identity'

type StudentRow={questionNo:string;content:string|null;answerText:string|null;wager:number|null;status:string;wagerScore?:number;speedScore?:number;pendingSpeedReason?:string|null;referenceAnswer?:string|null}
type StudentDetail={activityName:string;groupName:string;membershipId:string;wagerScore:number;speedScore:number;totalScore:number;rows:StudentRow[]}
type TeacherDetail={name:string;scoreBreakdown:'provided'|'not-provided';groups:{name:string;totalScore:number;wagerScore:number|null;speedScore:number|null;rank:number}[];questions:{questionNo:string;state:string;winner:string|null;answerText:string|null}[]}
const statusText:Record<string,string>={correct:'答對',incorrect:'答錯',pending:'待判定',unanswered:'未作答',unpublished:'本題尚未公布判定'}

/** Group history for students, owned activities for teachers; Google sign-in never grants answering or Sheets rights. */
export function History({role,navigate=url=>window.location.assign(url)}:{role:Role;navigate?:(url:string)=>void}){
 const [me,setMe]=useState<{signedIn:boolean;displayName?:string|null;teacherLinked?:boolean}>(),[items,setItems]=useState<HistoryItem[]>([]),[cursor,setCursor]=useState<string|null>(null)
 const [detail,setDetail]=useState<StudentDetail|TeacherDetail>(),[selected,setSelected]=useState<HistoryItem>()
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
 const ticket=useRef(0)
 async function load(){
  const current=++ticket.current;setLoading(true)
  try{
   const who=await identityMe(role);if(current!==ticket.current)return;setMe(who)
   if(who.signedIn&&(role==='student'||who.teacherLinked)){const page=await historyPage(role);if(current!==ticket.current)return;setItems(page.items);setCursor(page.nextCursor)}else{setItems([]);setCursor(null)}
  }catch(e){if(current===ticket.current)setError(errorMessage(e))}finally{if(current===ticket.current)setLoading(false)}
 }
 useEffect(()=>{const result=takeIdentityResult();if(result)(result.ok?setNotice:setError)(result.message);void load();return()=>{ticket.current++}},[role])
 async function act(task:()=>Promise<void>){if(busy)return;setBusy(true);setError('');setNotice('');try{await task()}catch(e){if(e instanceof ApiError&&e.status===401){setMe({signedIn:false});setItems([])}setError(errorMessage(e))}finally{setBusy(false)}}
 async function open(item:HistoryItem,membershipId=item.membershipId){
  const current=++ticket.current
  await act(async()=>{const value=await historyDetail<StudentDetail|TeacherDetail>(role,item.activityId,membershipId);if(current===ticket.current){setSelected(item);setDetail(value)}})
 }
 if(loading&&!me)return <section aria-busy="true"><p role="status">正在讀取歷史紀錄…</p></section>
 return <section className="teaching-card" aria-label="歷史紀錄">
  <h2>{role==='teacher'?'我的活動歷史':'本組歷史紀錄'}</h2>
  <p className="muted">Google 登入只用來查看歷史，與「Google 試算表授權」分開；登入不會給你作答資格，作答仍需組密碼。</p>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  {!me?.signedIn?<>
   <button disabled={busy} onClick={()=>void act(()=>startGoogleIdentity(role,'login',navigate))}>使用 Google 登入歷史紀錄</button>
   {role==='teacher'&&<button className="secondary" disabled={busy} onClick={()=>void act(()=>startGoogleIdentity('teacher','teacher-link',navigate))}>以目前老師帳號連結 Google</button>}
  </>:<>
   <p>已登入：{me.displayName??'Google 帳號'}</p>
   {role==='teacher'&&!me.teacherLinked&&<><p role="note">這個 Google 帳號尚未連結老師帳號。</p><button disabled={busy} onClick={()=>void act(()=>startGoogleIdentity('teacher','teacher-link',navigate))}>以目前老師帳號連結 Google</button></>}
   {role==='student'&&<button className="secondary" disabled={busy} onClick={()=>void act(()=>startGoogleIdentity('student','group-bind',navigate))}>把目前加入的小組綁定到這個 Google 帳號</button>}
   <button className="secondary" disabled={busy} onClick={()=>void act(async()=>{await identityLogout(role);setMe({signedIn:false});setItems([]);setDetail(undefined);setNotice('已登出；已綁定的紀錄會保留，下次登入仍可查看')})}>登出歷史紀錄</button>
   {(role==='student'||me.teacherLinked)&&(items.length===0?<p>目前沒有可查看的紀錄{role==='student'?'；請先加入小組並綁定。':'。'}</p>:<ul className="activity-list">{items.map(item=><li className="history-activity-row" key={item.membershipId??item.activityId}>
    <button className="secondary" disabled={busy} onClick={()=>void open(item)}>{item.activityName??item.name}{item.groupName?` · ${item.groupName}`:''} · {item.phase==='results'?'已結束':item.phase==='answer'?'作答中':'準備中'}</button>
    {role==='student'&&item.membershipId&&<button className="secondary" disabled={busy} onClick={()=>void act(async()=>{await unlinkMembership(item.activityId,item.membershipId!);setItems(list=>list.filter(i=>i.membershipId!==item.membershipId));if(selected?.membershipId===item.membershipId)setDetail(undefined);setNotice('已解除這個綁定；老師的活動紀錄不受影響')})}>解除綁定</button>}
   </li>)}</ul>)}
   {cursor&&<button className="secondary" disabled={busy} onClick={()=>void act(async()=>{const page=await historyPage(role,cursor);setItems(list=>[...list,...page.items]);setCursor(page.nextCursor)})}>載入更多</button>}
  </>}
  {detail&&'rows' in detail&&<article aria-label="本組紀錄">
   <h3>{detail.activityName} · {detail.groupName}</h3>
   <p>押注分 {detail.wagerScore} · 搶答分 {detail.speedScore} · 總分 {detail.totalScore}（只計已公布題目）</p>
   <table><thead><tr><th>題號</th><th>題目</th><th>本組答案／下注</th><th>判定</th><th>押注分／搶答分</th></tr></thead><tbody>
    {detail.rows.map(r=><tr key={r.questionNo}><td>{r.questionNo}</td><td>{r.content??'—'}{r.referenceAnswer?<small>（參考答案：{r.referenceAnswer}）</small>:null}</td><td>{r.answerText??'未作答'}／{r.wager??'—'}</td><td>{statusText[r.status]??r.status}</td><td>{r.wagerScore===undefined?'未公布':`${r.wagerScore}／${r.speedScore}${r.pendingSpeedReason?'（暫定）':''}`}</td></tr>)}
   </tbody></table>
  </article>}
  {detail&&'groups' in detail&&<article aria-label="活動紀錄">
   <h3>{detail.name}</h3>
   {detail.scoreBreakdown==='not-provided'&&<p className="muted">這場是舊規則活動，未提供押注分與搶答分的拆分。</p>}
   <table><thead><tr><th>名次</th><th>組別</th><th>押注分</th><th>搶答分</th><th>總分</th></tr></thead><tbody>
    {detail.groups.map(g=><tr key={g.name}><td>{g.rank}</td><td>{g.name}</td><td>{g.wagerScore??'未提供'}</td><td>{g.speedScore??'未提供'}</td><td>{g.totalScore}</td></tr>)}
   </tbody></table>
  </article>}
 </section>
}
