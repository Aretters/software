import React,{act,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
export function dom(){const el=document.createElement('div');document.body.append(el);const root=createRoot(el);return {el,async render(node:ReactNode){await act(async()=>root.render(node))},async close(){await act(async()=>root.unmount());el.remove()}}}
export async function input(el:HTMLInputElement|HTMLTextAreaElement,value:string){await act(async()=>{Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})}
export async function select(el:HTMLSelectElement,value:string){await act(async()=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))})}
export async function submit(el:HTMLFormElement){await act(async()=>{el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})}
export async function click(el:HTMLElement){await act(async()=>el.click())}
export function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r});return {promise,resolve}}
