import { Prepare } from './teacher/Prepare';
import { ScoringControls } from './teacher/ScoringControls';
// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { test, expect, vi } from 'vitest';
import { Answer } from './student/Answer';
import { available } from './api/scoring-fixtures';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
test('new mode requires explicit wager including valid zero and locks accepted answer', async () => {
    const el = document.createElement('div'), root = createRoot(el);
    document.body.append(el);
    const fetcher = vi.fn(async (_url: string, _options?: RequestInit) => Response.json({ accepted: true }));
    vi.stubGlobal('fetch', fetcher);
    try {
        await act(async () => root.render(<Answer id="a" questions={['1']} submissions={[]} refresh={() => { }} view={available}/>));
        const form = el.querySelector('form')!;
        (form.elements.namedItem('answerText') as HTMLInputElement).value = '合成答案';
        await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        expect(el.textContent).toContain('請選擇');
        expect(fetcher).not.toHaveBeenCalled();
        (form.elements.namedItem('wager') as HTMLSelectElement).value = '0';
        await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({ wager: 0 });
        expect(el.textContent).toContain('本組已送出');
        expect(el.querySelector('form')).toBeNull();
    }
    finally {
        await act(async () => root.unmount());
        el.remove();
        vi.unstubAllGlobals();
    }
});
test('teacher can open and close a round, then sees the rejudgment delta and version conflict', async () => {
    const el = document.createElement('div'), root = createRoot(el);
    const requests: {
        path: string;
        body: any;
        method: string;
    }[] = [];
    let conflict = false;
    vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => {
        requests.push({ path, body: JSON.parse(String(options?.body)), method: String(options?.method) });
        return conflict ? Response.json({ message: '畫面版本已更新，請重新載入' }, { status: 409 }) : Response.json({ delta: 3 });
    }));
    const round = { questionNo: '1', ordinal: 0, status: 'pending' as const, revision: 0, openedAt: null, priorityUntil: null, closedAt: null };
    const view = { ...available, rounds: [round], groups: [{ id: 'g', name: '甲', totalScore: 3, submissions: [{ questionNo: '1', answerText: '答案', wager: 3, status: 'correct' as const, revision: 1, delta: 3 }] }] };
    try {
        await act(async () => root.render(<ScoringControls id="a" view={view}/>));
        await act(async () => { Array.from(el.querySelectorAll('button')).find(b => b.textContent === '開放第 1 題')!.click(); });
        expect(requests[0].body).toMatchObject({ questionNo: '1', expectedRevision: 0 });
        await act(async () => root.render(<ScoringControls id="a" view={{ ...view, rounds: [{ ...round, status: 'open', revision: 1 }] }}/>));
        await act(async () => { Array.from(el.querySelectorAll('button')).find(b => b.textContent === '關閉第 1 題')!.click(); });
        expect(requests[1].path).toContain('/rounds/close');
        await act(async () => root.render(<ScoringControls id="a" view={{ ...view, rounds: [{ ...round, status: 'closed', revision: 2 }] }}/>));
        const button = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('判為答錯'))!;
        expect(button.textContent).toContain('-6');
        conflict = true;
        await act(async () => button.click());
        expect(requests[2].method).toBe('PUT');
        expect(requests[2].body.expectedRevision).toBe(1);
        expect(el.textContent).toContain('畫面版本已更新');
    }
    finally {
        await act(async () => root.unmount());
        vi.unstubAllGlobals();
    }
});
test('full teacher page restores selected activity and round after refresh', async () => {
    const el = document.createElement('div'), root = createRoot(el);
    history.replaceState(null, '', '/teacher?activity=a');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (url === '/teacher/session')
            return Response.json({ teacher: { id: 't', displayName: '老師', username: 'teacher' } });
        if (url === '/teacher/activities')
            return Response.json({ activities: [{ activityId: 'a', activityCode: '123456', name: '課堂', phase: 'answer' }] });
        return Response.json({ ...available, currentRound: undefined, rounds: [{ ...available.currentRound!, status: 'pending', revision: 0 }] });
    }));
    try {
        await act(async () => root.render(<Prepare />));
        expect(el.textContent).toContain('課堂');
        expect(el.textContent).toContain('開放第 1 題');
        expect(el.querySelector('[name=username]')).toBeNull();
    }
    finally {
        await act(async () => root.unmount());
        vi.unstubAllGlobals();
        history.replaceState(null, '', '/');
    }
});
