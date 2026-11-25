import {useState,type KeyboardEvent} from 'react'

/** 008 parity: ending the whole activity by hand needs an explicit confirmation; "back" has the default focus and Escape cancels. */
export function EndActivity({name,busy,onConfirm}:{name:string;busy:boolean;onConfirm:()=>void}){
  const [open,setOpen]=useState(false)
  if(!open)return <button disabled={busy} onClick={()=>setOpen(true)}>結束活動</button>
  return <section className="teaching-card" role="alertdialog" aria-labelledby="end-title" onKeyDown={(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}}>
    <h4 id="end-title">結束「{name}」整場活動？</h4>
    <p>結束後學生會停止作答、畫面切換到結果；結束後仍可改判，分數會自動更新。</p>
    <button type="button" className="secondary" autoFocus onClick={()=>setOpen(false)}>返回搶答</button> <button disabled={busy} onClick={()=>{setOpen(false);onConfirm()}}>確認結束</button>
  </section>
}
