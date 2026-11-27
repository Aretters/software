import {useEffect,useRef,type ReactNode} from 'react'
import {WorkspaceNav,type NavItem} from './WorkspaceNav'
export type {NavItem} from './WorkspaceNav'
export function WorkspaceShell({title,items,current,onNavigate,children,account}:{title:string;items:NavItem[];current?:string;onNavigate:(href:string)=>void;children:ReactNode;account?:NavItem}){
  const heading=useRef<HTMLHeadingElement>(null),first=useRef(true)
  useEffect(()=>{if(first.current){first.current=false;return}heading.current?.focus()},[current])
  return <section className="workspace-shell"><WorkspaceNav items={items} current={current} onNavigate={onNavigate} account={account}/><h1 ref={heading} tabIndex={-1} className="page-title">{title}</h1><div className="workspace-content">{children}</div></section>
}
