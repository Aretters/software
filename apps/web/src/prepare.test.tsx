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
    // A historical (version 1) activity imports answer cells only and says so.
    expect(host.textContent).toContain('此活動沿用原格位匯入，不會帶入題文');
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

// 012 T023: a preview whose questions have no question-text column says so once, above the table.
test('a worksheet without a question-text column shows the whole-table hint', async () => {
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
            return Response.json({ phase: 'prepare', questions: [], groups: [], units: [], submissions: [], results: [], rulesEdition: 2, rulesVersion: 'classroom-v1', openingMode: 'all', profile: 'extended' });
        if (url.endsWith('/import'))
            return Response.json({ preview: true, count: 2, units: 2, existingQuestions: 0, previewToken: 'a'.repeat(64), questions: [{ questionNo: '1', cell: 'G5', status: 'no-header' }, { questionNo: '2', cell: 'G7', status: 'no-header' }] });
        return Response.json({ items: [], batches: [], questions: [], rows: [] });
    });
    vi.stubGlobal('fetch', request);
    await act(async () => root.render(<Prepare />));
    await submit(host.querySelector('form')!, { username: 'teacher', password: 'test-token' });
    await submit(host.querySelector('form')!, { name: '課堂' });
    await act(async()=>host.querySelector<HTMLButtonElement>('[data-work="questions"]')!.click());
    const f = host.querySelector<HTMLInputElement>('input[name="spreadsheetId"]')!.closest('form') as HTMLFormElement;
    (f.elements.namedItem('spreadsheetId') as HTMLInputElement).value = 'test-sheet';
    (f.elements.namedItem('sheetName') as HTMLInputElement).value = '學習單';
    (f.elements.namedItem('expectedCount') as HTMLInputElement).value = '2';
    await act(async()=>[...host.querySelectorAll('button')].find(x=>x.textContent==='預覽題目與答案格')!.click());
    expect(host.textContent).toContain('此表未辨識到題文');
});

// 012 T006: the preview shows question number, text and answer cell; after confirming, the list is updated and 編輯 1 shows the text.
test('preview shows number, text and answer cell; after confirm the list updates and 編輯 1 shows the text', async () => {
    let saved = false;
    const questionItems = [1, 2].map(n => ({ questionNo: String(n), unitId: String(n), ordinal: n - 1, content: `第 ${n} 題題文`, kind: 'short', referenceAnswer: '', options: [], revision: 1 }));
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (url === '/teacher/session') return Response.json({ message: '請登入' }, { status: 401 });
        if (url === '/teacher/login') return Response.json({ teacher: { id: 't', displayName: '老師', username: 'teacher' } });
        if (url === '/teacher/activities' && options?.method === 'POST') return Response.json({ activityId: 'class', activityCode: '123456', name: '課堂', phase: 'prepare' }, { status: 201 });
        if (url === '/teacher/activities') return Response.json({ activities: [] });
        if (url.endsWith('/view')) return Response.json({ phase: 'prepare', activityRevision: saved ? 1 : 0, questions: saved ? ['1', '2'] : [], rulesEdition: 2, rulesVersion: 'classroom-v1', openingMode: 'all', profile: 'extended', groups: [], units: saved ? [{ id: '1', ordinal: 0, status: 'pending', revision: 1 }, { id: '2', ordinal: 1, status: 'pending', revision: 1 }] : [], submissions: [], results: [] });
        if (url.endsWith('/questions')) return Response.json({ items: saved ? questionItems : [], batches: [], questions: [], rows: [] });
        if (url.endsWith('/import')) {
            const body = JSON.parse(String(options?.body));
            if (body.preview) return Response.json({ preview: true, count: 2, units: 2, existingQuestions: 0, previewToken: 'b'.repeat(64), questions: [{ questionNo: '1', cell: 'D5', content: '第 1 題題文', status: 'recognized' }, { questionNo: '2', cell: 'D7', content: '第 2 題題文', status: 'recognized' }] });
            saved = true;
            return Response.json({ questions: [{ questionNo: '1', cell: 'D5' }, { questionNo: '2', cell: 'D7' }] });
        }
        return Response.json({ items: [], batches: [], questions: [], rows: [] });
    });
    vi.stubGlobal('fetch', request);
    await act(async () => root.render(<Prepare />));
    await submit(host.querySelector('form')!, { username: 'teacher', password: 'test-token' });
    await submit(host.querySelector('form')!, { name: '課堂' });
    await act(async () => host.querySelector<HTMLButtonElement>('[data-work="questions"]')!.click());
    const f = host.querySelector<HTMLInputElement>('input[name="spreadsheetId"]')!.closest('form') as HTMLFormElement;
    (f.elements.namedItem('spreadsheetId') as HTMLInputElement).value = 'test-sheet';
    (f.elements.namedItem('sheetName') as HTMLInputElement).value = '學習單';
    (f.elements.namedItem('expectedCount') as HTMLInputElement).value = '2';
    await act(async () => [...host.querySelectorAll('button')].find(x => x.textContent === '預覽題目與答案格')!.click());
    // The preview shows the number, the text and the answer cell of each question.
    expect(host.textContent).toContain('第 1 題題文');
    expect(host.textContent).toContain('D5');
    // After confirming, the list is updated and 編輯 1 shows the text of question 1.
    await submit(f, {});
    expect(host.textContent).toContain('已匯入');
    // The live view polls: once it reports the saved revision the editor reloads, and 編輯 1 shows the stored text.
    await act(async () => { await new Promise(r => setTimeout(r, 1200)); });
    const edit = [...host.querySelectorAll('button')].find(x => x.textContent === '編輯 1');
    expect(edit).toBeTruthy();
    await act(async () => edit!.click());
    expect([...host.querySelectorAll('textarea')].some(t => t.value === '第 1 題題文')).toBe(true);
});

// 012 T015: cancelling a replacement sends nothing; a changed source clears the preview and needs a new one; a confirmed
// replacement uses the token of the preview the teacher just checked.
test('cancelling a replacement sends nothing; a changed source asks for a new preview; replacement uses the checked token',async()=>{
    const imports: Record<string, unknown>[] = [];
    let mode: 'exists' | 'changed' | 'ok' = 'exists';
    const previews: string[] = ['d'.repeat(64), 'e'.repeat(64), 'f'.repeat(64)];
    const request = vi.fn(async (url: string, options?: RequestInit) => {
        if (url === '/teacher/session') return Response.json({ message: '請登入' }, { status: 401 });
        if (url === '/teacher/login') return Response.json({ teacher: { id: 't', displayName: '老師', username: 'teacher' } });
        if (url === '/teacher/activities' && options?.method === 'POST') return Response.json({ activityId: 'class', activityCode: '123456', name: '課堂', phase: 'prepare' }, { status: 201 });
        if (url === '/teacher/activities') return Response.json({ activities: [] });
        if (url.endsWith('/view')) return Response.json({ phase: 'prepare', questions: [], rulesEdition: 2, rulesVersion: 'classroom-v1', openingMode: 'all', profile: 'extended', groups: [], units: [], submissions: [], results: [] });
        if (url.endsWith('/questions')) return Response.json({ items: [], batches: [], questions: [], rows: [] });
        if (url.endsWith('/import')) {
            const body = JSON.parse(String(options?.body));
            imports.push(body);
            if (body.preview) return Response.json({ preview: true, count: 2, units: 2, existingQuestions: 2, previewToken: previews[imports.filter(b => b.preview).length - 1], questions: [{ questionNo: '1', cell: 'D5', content: '第 1 題題文', status: 'recognized' }, { questionNo: '2', cell: 'D7', content: '第 2 題題文', status: 'recognized' }] }, { status: 200 });
            if (body.replace) return Response.json({ questions: [{ questionNo: '1', cell: 'D5' }] });
            if (mode === 'changed') return Response.json({ code: 'PREVIEW_CHANGED', message: '題文、答案格或活動已變更，請重新預覽' }, { status: 409 });
            return Response.json({ code: 'QUESTIONS_EXIST', message: '這場活動已有 2 題題目；匯入會以學習單取代全部題目、題文與參考答案' }, { status: 409 });
        }
        return Response.json({});
    });
    vi.stubGlobal('fetch', request);
    await act(async () => root.render(<Prepare />));
    await submit(host.querySelector('form')!, { username: 'teacher', password: 'test-token' });
    await submit(host.querySelector('form')!, { name: '課堂' });
    await act(async () => host.querySelector<HTMLButtonElement>('[data-work="questions"]')!.click());
    const f = host.querySelector<HTMLInputElement>('input[name="spreadsheetId"]')!.closest('form') as HTMLFormElement;
    (f.elements.namedItem('spreadsheetId') as HTMLInputElement).value = 'test-sheet';
    (f.elements.namedItem('sheetName') as HTMLInputElement).value = '學習單';
    (f.elements.namedItem('expectedCount') as HTMLInputElement).value = '2';
    const preview = () => act(async () => [...host.querySelectorAll('button')].find(x => x.textContent === '預覽題目與答案格')!.click());
    await preview();
    // A version-2 activity imports text, so the historical-activity note is not shown.
    expect(host.textContent).not.toContain('不會帶入題文');
    // The question-text preview already lists the full replacement scope before the teacher confirms anything.
    const scope = [...host.querySelectorAll('[role="alert"]')].find(e => e.textContent?.includes('已有 2 題'))!;
    for (const part of ['題文', '題型', '選項', '正解', '參考答案', '舊搶答單位', '押注設定', '簡答題']) expect(scope.textContent).toContain(part);
    // Confirming over saved questions asks first; cancelling sends nothing.
    await submit(f, {});
    expect(host.querySelector('[role="alertdialog"]')!.textContent).toContain('已有 2 題');
    await act(async () => [...host.querySelector('[role="alertdialog"]')!.querySelectorAll('button')].find(b => b.textContent === '取消')!.click());
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    expect(imports.filter(b => b.replace)).toHaveLength(0);
    // The source changes after the preview: the preview is cleared and the teacher must preview again.
    mode = 'changed';
    await preview();
    await submit(f, {});
    expect(host.textContent).not.toContain('第 1 題題文');
    expect(host.textContent).toContain('重新預覽');
    // Previewing again shows the new preview; confirming asks for the replacement again and reuses that same checked token.
    mode = 'exists';
    await preview();
    expect(host.textContent).toContain('第 1 題題文');
    await submit(f, {});
    const dialog = host.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain('已有 2 題');
    await act(async () => [...dialog.querySelectorAll('button')].find(b => b.textContent === '取代並匯入')!.click());
    const replaces = imports.filter(b => b.replace);
    expect(replaces).toHaveLength(1);
    expect(replaces[0]).toMatchObject({ spreadsheetId: 'test-sheet', sheetName: '學習單', mode: 'question-text', expectedCount: 2, previewToken: previews[2] });
    expect(host.textContent).toContain('已匯入 1 題');
});
