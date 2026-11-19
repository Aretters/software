// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {test,expect,vi} from 'vitest';
import {CsvDownload} from './teacher/CsvDownload';
(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
test.each([200,401,409,500])('CSV download validates response before creating a file: %s',async status=>{
 const el=document.createElement('div'),root=createRoot(el);const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 const create=vi.fn(()=> 'blob:test'),revoke=vi.fn();vi.stubGlobal('URL',class extends URL {static createObjectURL=create;static revokeObjectURL=revoke});
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(status===200?'題號,答案':JSON.stringify({message:'請先結束活動'}),{status,headers:{'Content-Type':status===200?'text/csv':'application/json'}})));
 try{await act(async()=>root.render(<CsvDownload id="a"/>));await act(async()=>el.querySelector('button')!.click());expect(create).toHaveBeenCalledTimes(status===200?1:0);expect(click).toHaveBeenCalledTimes(status===200?1:0);if(status!==200)expect(el.querySelector('[role=alert]')?.textContent).toContain('請先結束活動');}
 finally{await act(async()=>root.unmount());click.mockRestore();vi.unstubAllGlobals()}
});
test('network failure offers retry without a fake file',async()=>{const el=document.createElement('div'),root=createRoot(el);vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('Failed to fetch')));try{await act(async()=>root.render(<CsvDownload id="a"/>));await act(async()=>el.querySelector('button')!.click());expect(el.textContent).toContain('確認網路');expect(el.querySelector('button')?.disabled).toBe(false)}finally{await act(async()=>root.unmount());vi.unstubAllGlobals()}});
