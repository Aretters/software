import {useEffect,useRef,useState} from 'react'
export type NavItem={id:string;label:string;href:string}
export function WorkspaceNav({items,current,onNavigate,account}:{items:NavItem[];current?:string;onNavigate:(href:string)=>void;account?:NavItem}){
  const [open,setOpen]=useState<'menu'|'account'>(),menu=useRef<HTMLButtonElement>(null),accountButton=useRef<HTMLButtonElement>(null)
  const close=(restore=false)=>{if(restore)(open==='menu'?menu:accountButton).current?.focus();setOpen(undefined)}
  useEffect(()=>{setOpen(undefined)},[current])
  useEffect(()=>{const change=()=>close(true);const media=window.matchMedia?.('(max-width: 1120px)');media?.addEventListener('change',change);return()=>media?.removeEventListener('change',change)},[open])
  return <div className="workspace-navigation" onKeyDown={e=>{if(e.key==='Escape'&&open){e.preventDefault();close(true)}}}>
    <button ref={menu} className="secondary workspace-menu-trigger" aria-label="開啟目錄" aria-expanded={open==='menu'} aria-controls="workspace-menu" onClick={()=>setOpen(open==='menu'?undefined:'menu')}>目錄</button>
    <nav id="workspace-menu" className={'workspace-menu '+(open==='menu'?'is-open':'')} aria-label="工作區目錄">{items.map(item=><a key={item.id} href={item.href} aria-current={current===item.id?'page':undefined} onClick={e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();close();onNavigate(item.href)}}>{item.label}</a>)}</nav>
    {account&&<div className="workspace-account"><button className="secondary" ref={accountButton} aria-expanded={open==='account'} onClick={()=>setOpen(open==='account'?undefined:'account')}>帳號</button>{open==='account'&&<div className="workspace-account-menu"><a href={account.href} onClick={e=>{e.preventDefault();close();onNavigate(account.href)}}>{account.label}</a></div>}</div>}
  </div>
}
