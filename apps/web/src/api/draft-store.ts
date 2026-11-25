export type DraftAnswer={answerText?:string;optionId?:string;optionIds?:string[];wager?:number}
export type AnswerDraft={version:1;requestId:string;answers:Record<string,DraftAnswer>}
export function draftKey(activity:string,group:string,generation:string,unit:string,definitionRevision:string){return 'classroom-draft:'+JSON.stringify([activity,group,generation,unit,definitionRevision])}
function valid(value:unknown):value is AnswerDraft{
  if(!value||typeof value!=='object')return false
  const d=value as AnswerDraft
  if(d.version!==1||typeof d.requestId!=='string'||!/^[a-f0-9-]{36}$/i.test(d.requestId)||!d.answers||typeof d.answers!=='object'||Array.isArray(d.answers)||Object.keys(d.answers).length>20||Object.keys(d).some(k=>!['version','requestId','answers'].includes(k)))return false
  return Object.entries(d.answers).every(([q,a])=>/^[1-9]\d*(?:（[1-9]\d*）)?$/.test(q)&&a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).every(k=>['answerText','optionId','optionIds','wager'].includes(k))&&(a.optionIds===undefined||Array.isArray(a.optionIds)&&a.optionIds.length<=8&&a.optionIds.every(o=>typeof o==='string'&&/^[\w-]{1,64}$/.test(o)))&&(a.answerText===undefined||typeof a.answerText==='string'&&Array.from(a.answerText).length<=512&&!a.answerText.includes('\0'))&&(a.optionId===undefined||typeof a.optionId==='string'&&/^[\w-]{1,64}$/.test(a.optionId))&&(a.wager===undefined||Number.isInteger(a.wager)&&a.wager>=0&&a.wager<=3))
}
export function loadDraft(storage:Pick<Storage,'getItem'>,key:string):{draft?:AnswerDraft;error?:string}{
  try{const raw=storage.getItem(key);if(raw===null)return {};if(raw.length>65536)throw Error();const value:unknown=JSON.parse(raw);if(!valid(value))throw Error();return {draft:value}}catch{return {error:'無法恢復草稿，請檢查目前答案後再送出'}}
}
export function saveDraft(storage:Pick<Storage,'setItem'>,key:string,draft:AnswerDraft):string|undefined{
  try{if(!valid(draft))throw Error();storage.setItem(key,JSON.stringify(draft));return undefined}catch{return '草稿無法儲存；目前畫面的答案仍保留，請勿關閉此頁'}
}
export function removeDraft(storage:Pick<Storage,'removeItem'>,key:string){try{storage.removeItem(key)}catch{/* Accepted server answers remain authoritative. */}}
export function clearClassroomDrafts(storage:Storage){try{for(let i=storage.length-1;i>=0;i--){const key=storage.key(i);if(key?.startsWith('classroom-draft:'))storage.removeItem(key)}}catch{/* Storage may be unavailable. */}}
