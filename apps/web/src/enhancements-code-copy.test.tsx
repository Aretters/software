// @vitest-environment jsdom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {test,expect,vi} from 'vitest'
import {CodeCopy} from './teacher/CodeCopy'
;(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
test('code copying contains only the code and denial offers selectable manual text',async()=>{
  const el=document.createElement('div'),root=createRoot(el),copy=vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator',{clipboard:{writeText:copy}})
  try{await act(async()=>root.render(<CodeCopy code="123456"/>));await act(async()=>el.querySelector('button')!.click());expect(copy).toHaveBeenCalledWith('123456');expect(el.textContent).toContain('已複製');copy.mockRejectedValueOnce(Error('denied'));await act(async()=>el.querySelector('button')!.click());expect(el.textContent).toContain('手動複製');expect(el.querySelector('input')?.value).toBe('123456')}finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})

for(const [kind,code,label] of [['uid','sub-student-123','UID'],['course','ABCDEFGH23','課程代碼']] as const)test('copies '+label+' with the correct label and enabled button',async()=>{
 const el=document.createElement('div'),root=createRoot(el),copy=vi.fn().mockResolvedValue(undefined)
 vi.stubGlobal('navigator',{clipboard:{writeText:copy}})
 try{
  await act(async()=>root.render(<CodeCopy code={code} kind={kind}/>))
  const button=el.querySelector('button')!;expect(button.textContent).toBe('複製'+label);expect(button.disabled).toBe(false)
  await act(async()=>button.click());expect(copy).toHaveBeenCalledWith(code);expect(el.textContent).toContain(label+'已複製')
 }finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}
})
test('empty UID and invalid activity codes cannot be copied',async()=>{
 const el=document.createElement('div'),root=createRoot(el)
 try{
  await act(async()=>root.render(<CodeCopy code="" kind="uid"/>));expect(el.querySelector('button')!.disabled).toBe(true)
  await act(async()=>root.render(<CodeCopy code="sub-student-123"/>));expect(el.querySelector('button')!.disabled).toBe(true);expect(el.querySelector('button')!.textContent).toBe('複製活動代碼')
 }finally{await act(async()=>root.unmount())}
})
