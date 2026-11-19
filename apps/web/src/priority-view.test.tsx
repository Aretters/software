// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { test, expect } from 'vitest';
import { Answer } from './student/Answer';
import { priority } from './api/scoring-fixtures';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
test('non-priority group waits until the server deadline and a closed round cannot submit', async () => {
    const el = document.createElement('div'), root = createRoot(el);
    try {
        await act(async () => root.render(<Answer id="a" questions={['1']} submissions={[]} refresh={() => { }} view={priority} timeSync={{ epoch: 12000, monotonic: performance.now() }}/>));
        expect(el.querySelector('form')).toBeNull();
        expect(el.textContent).toContain('優先');
        await act(async () => root.render(<Answer id="a" questions={['1']} submissions={[]} refresh={() => { }} view={priority} timeSync={{ epoch: 13000, monotonic: performance.now() }}/>));
        expect(el.querySelector('form')).not.toBeNull();
        await act(async () => root.render(<Answer id="a" questions={['1']} submissions={[]} refresh={() => { }} view={{ ...priority, currentRound: { ...priority.currentRound!, status: 'closed' } }}/>));
        expect(el.querySelector('form')).toBeNull();
        expect(el.textContent).toContain('等待老師');
    }
    finally {
        await act(async () => root.unmount());
    }
});
