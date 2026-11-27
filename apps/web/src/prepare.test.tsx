// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { Join } from './student/Join';
import { Prepare } from './teacher/Prepare';
const env = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT: boolean;
};
env.IS_REACT_ACT_ENVIRONMENT = true;
const host = document.createElement('div');
document.body.append(host);
let root = createRoot(host);
async function submit(form: HTMLFormElement, values: Record<string, string>) {
    for (const [name, value] of Object.entries(values))
        (form.elements.namedItem(name) as HTMLInputElement).value = value;
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
}
afterEach(async () => {
    await act(async () => root.unmount());
    root = createRoot(host);
    vi.unstubAllGlobals();
});
test('student can join and wait; errors are readable and do not enter waiting', async () => {
    let joins = 0;
    const request = vi.fn(async (url: string) => {
        if (url === '/student/session')
            return Response.json({ message: '請加入' }, { status: 401 });
        if (url === '/student/activities/join') {
            joins++;
            return joins === 1 ? Response.json({ message: '找不到此活動代碼' }, { status: 400 }) : Response.json({ activityId: 'class', groupName: '甲組' }, { status: 201 });
        }
        return Response.json({ phase: 'prepare' });
    });
    vi.stubGlobal('fetch', request);
    await act(async () => root.render(<Join />));
    const form = host.querySelector('form')!;
    await submit(form, { activityCode: '000000', groupName: '甲組' });
    expect(host.textContent).toContain('找不到此活動代碼');
    expect(host.textContent).not.toContain('等待老師');
    await submit(form, { activityCode: '012345', groupName: '甲組' });
    expect(host.textContent).toContain('等待老師');
    expect(host.textContent).toContain('甲組');
});
test('teacher can log in, create an activity, and see imported answer cells', async () => {
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (url === '/teacher/session')
            return Response.json({ message: '請登入' }, { status: 401 });
        if (url === '/teacher/login')
            return Response.json({ teacher: { id: 't', displayName: '老師', username: 'teacher' } });
        if (url === '/teacher/activities' && options?.method === 'POST')
            return Response.json({ activityId: 'class', activityCode: '123456', name: '課堂', phase: 'prepare' }, { status: 201 });
        if (url === '/teacher/activities')
            return Response.json({ activities: [] });
        if (url.endsWith('/view'))
            return Response.json({ phase: 'prepare', questions: [] });
        return Response.json({ questions: [{ questionNo: '1（1）', cell: 'H5' }] });
    });
    vi.stubGlobal('fetch', request);
    await act(async () => root.render(<Prepare />));
    await submit(host.querySelector('form')!, { username: 'teacher', password: 'test-token' });
    await submit(host.querySelector('form')!, { name: '課堂' });
    expect(host.textContent).toContain('123456');
    await act(async()=>{host.querySelector<HTMLButtonElement>('[data-work="questions"]')!.click()});
    await submit(host.querySelector('form')!, { spreadsheetId: 'test-sheet', sheetName: '學習單', expectedCount: '6' });
    expect(host.textContent).toContain('H5');
});
test('importing over saved questions asks before replacing them', async () => {
    const imports: Record<string, unknown>[] = [];
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (url === '/teacher/session')
            return Response.json({ message: '請登入' }, { status: 401 });
        if (url === '/teacher/login')
            return Response.json({ teacher: { id: 't', displayName: '老師', username: 'teacher' } });
        if (url === '/teacher/activities' && options?.method === 'POST')
            return Response.json({ activityId: 'class', activityCode: '123456', name: '課堂', phase: 'prepare' }, { status: 201 });
        if (url === '/teacher/activities')
            return Response.json({ activities: [] });
        if (url.endsWith('/view'))
            return Response.json({ phase: 'prepare', questions: [] });
        if (url.endsWith('/import')) {
            const body = JSON.parse(String(options?.body));
            imports.push(body);
            return body.replace ? Response.json({ questions: [{ questionNo: '1', cell: 'G5' }] }) : Response.json({ code: 'QUESTIONS_EXIST', message: '這場活動已有 2 題題目；匯入會以學習單取代全部題目、題文與參考答案' }, { status: 409 });
        }
        return Response.json({});
    });
    vi.stubGlobal('fetch', request);
    await act(async () => root.render(<Prepare />));
    await submit(host.querySelector('form')!, { username: 'teacher', password: 'test-token' });
    await submit(host.querySelector('form')!, { name: '課堂' });
    await act(async()=>host.querySelector<HTMLButtonElement>('[data-work="questions"]')!.click());
    await submit(host.querySelector('form')!, { spreadsheetId: 'test-sheet', sheetName: '學習單', expectedCount: '1' });
    const dialog = host.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain('已有 2 題');
    expect(host.textContent).not.toContain('活動已變更');
    await act(async () => { [...dialog.querySelectorAll('button')].find(b => b.textContent === '取代並匯入')!.click(); });
    expect(imports.map(body => body.replace ?? false)).toEqual([false, true]);
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    expect(host.textContent).toContain('已匯入 1 題');
});
