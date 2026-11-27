import {useState,useRef,useEffect} from 'react'
type CodeKind='activity'|'course'|'uid'
export function CodeCopy({code,kind='activity'}:{code:string;kind?:CodeKind}){
  const label=kind==='uid'?'UID':kind==='course'?'課程代碼':'活動代碼'
  const valid=kind==='uid'?/^[\w-]{1,255}$/.test(code):kind==='course'?/^[A-Z2-9]{10}$/.test(code):/^\d{6}$/.test(code)
  const [notice,setNotice]=useState(''),latest=useRef({code,kind});latest.current={code,kind}
  useEffect(()=>setNotice(''),[code,kind])
  async function copy(){if(!valid)return;const current=()=>latest.current.code===code&&latest.current.kind===kind;try{await navigator.clipboard.writeText(code);if(current())setNotice(`${label}已複製`)}catch{if(current())setNotice(`無法自動複製，請選取下面${label}手動複製`)}}
  return <div><button type="button" className="secondary" disabled={!valid} onClick={()=>void copy()}>複製{label}</button>{notice&&<p role="status">{notice}</p>}<label>可手動選取的{label}<input readOnly value={code} onFocus={e=>e.currentTarget.select()}/></label></div>
}
