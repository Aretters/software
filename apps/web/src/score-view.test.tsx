// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { test, expect, vi } from 'vitest';
import { Join } from './student/Join';
import { ScorePanel } from './student/ScorePanel';
import { negative, pending } from './api/scoring-fixtures';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
test('own total is visible in waiting, answer and results; pending does not predict a score', async () => {
    const el = document.createElement('div'), root = createRoot(el);
    try {
        for (const phase of ['prepare', 'answer', 'results'] as const) {
            await act(async () => root.render(<ScorePanel view={{ ...negative, phase }}/>));
            expect(el.textContent).toContain('本組總分');
            expect(el.textContent).toContain('-3');
            expect(el.textContent).toContain('-6');
        }
        await act(async () => root.render(<ScorePanel view={{ ...pending, totalScore: 0 }}/>));
        expect(el.textContent).toContain('待判定');
    }
    finally {
        await act(async () => root.unmount());
    }
});
test('student page restores its session and polling recovers from a temporary disconnect', async () => {
    vi.useFakeTimers();
    let polls = 0;
    const el = document.createElement('div'), root = createRoot(el);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (url === '/student/session')
            return Response.json({ activityId: 'a', groupName: '甲' });
        polls++;
        if (polls === 2)
            throw new Error('Failed to fetch');
        return Response.json(polls >= 3 ? negative : { ...pending, totalScore: 0 });
    }));
    try {
        await act(async () => root.render(<Join />));
        expect(el.textContent).toContain('本組總分');
        expect(el.querySelector('[name=activityCode]')).toBeNull();
        await act(async () => vi.advanceTimersByTimeAsync(650));
        expect(el.textContent).toContain('正在重試');
        await act(async () => vi.advanceTimersByTimeAsync(1200));
        expect(el.textContent).toContain('-3');
        expect(el.textContent).not.toContain('正在重試');
    }
    finally {
        await act(async () => root.unmount());
        vi.unstubAllGlobals();
        vi.useRealTimers();
    }
});
