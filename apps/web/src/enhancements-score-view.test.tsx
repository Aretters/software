// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, test } from 'vitest'
import { ScoreBreakdown } from './results/ScoreBreakdown'
;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT=true

test('two score components show negative totals and preserve pending instead of treating it as confirmed zero', async () => {
  const el=document.createElement('div'),root=createRoot(el)
  try {
    await act(async()=>root.render(<ScoreBreakdown wagerScore={-3} speedScore={0} pendingReason="earlier-pending"/>))
    expect(el.textContent).toContain('押注分：-3')
    expect(el.textContent).toContain('搶答分：0')
    expect(el.textContent).toContain('獎勵待確認')
    await act(async()=>root.render(<ScoreBreakdown error="連線中斷"/>))
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('連線中斷')
    expect(el.textContent).not.toContain('合計：0')
  } finally { await act(async()=>root.unmount()) }
})
