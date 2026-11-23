import {useState,useRef,useEffect} from 'react'
export function CodeCopy({code}:{code:string}){
  const [notice,setNotice]=useState(''),latest=useRef(code);latest.current=code
  useEffect(()=>setNotice(''),[code])
  async function copy(){try{await navigator.clipboard.writeText(code);if(latest.current===code)setNotice('活動代碼已複製')}catch{if(latest.current===code)setNotice('無法自動複製，請選取下面代碼手動複製')}}
  return <div><button type="button" className="secondary" disabled={!/^\d{6}$/.test(code)} onClick={()=>void copy()}>複製活動代碼</button>{notice&&<p role="status">{notice}</p>}<label>可手動選取的活動代碼<input readOnly value={code} onFocus={e=>e.currentTarget.select()}/></label></div>
}
