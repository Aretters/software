import {expect,test} from 'vitest'
import {draftKey,loadDraft,saveDraft} from './api/draft-store'
test('draft namespace isolates session generation and keeps an explicit zero wager',()=>{
  const map=new Map<string,string>(),storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},removeItem:(k:string)=>{map.delete(k)}}
  const key=draftKey('activity','group','generation','1','v1')
  expect(saveDraft(storage,key,{version:1,requestId:'00000000-0000-4000-8000-000000000001',answers:{'1':{answerText:'未送出',wager:0}}})).toBeUndefined()
  expect(loadDraft(storage,key).draft?.answers['1'].wager).toBe(0)
  expect(loadDraft(storage,draftKey('activity','group','other','1','v1')).draft).toBeUndefined()
  expect([...map.values()].join('')).not.toMatch(/password|token/)
})
test('bad JSON and storage failures produce clear errors instead of losing the active form',()=>{
  expect(loadDraft({getItem:()=>'{broken'},'key').error).toBeTruthy()
  expect(loadDraft({getItem:()=>JSON.stringify({version:1,answers:{password:{answerText:'bad'}}})},'key').error).toBeTruthy()
  expect(saveDraft({setItem:()=>{throw Error('quota')}},'key',{version:1,requestId:'00000000-0000-4000-8000-000000000001',answers:{}})).toContain('草稿')
})
