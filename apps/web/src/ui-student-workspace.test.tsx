// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {expect,test} from 'vitest'
import {StudentWorkspace} from './student/StudentWorkspace'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
test('student sees group and phase before answers, with published own score afterwards',async()=>{
 const el=document.createElement('div'),root=createRoot(el)
 try{await act(async()=>root.render(<StudentWorkspace groupName="甲組" phase="answer" score={<p>已發布總分 -3</p>}><form><label>本題答案<input/></label><button>送出</button></form></StudentWorkspace>));const text=el.textContent!;expect(text.indexOf('甲組')).toBeLessThan(text.indexOf('本題答案'));expect(text.indexOf('本題答案')).toBeLessThan(text.indexOf('已發布總分'));await act(async()=>root.render(<StudentWorkspace groupName="甲組"><p>等待確認</p></StudentWorkspace>));expect(el.textContent).not.toContain('作答中');expect(el.textContent).toContain('正在確認活動狀態')}finally{await act(async()=>root.unmount())}
})
