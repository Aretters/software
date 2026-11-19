// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, test, vi } from 'vitest'
import { Answer } from './student/Answer'
import { activityFixtures } from './api/fixtures'

const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
env.IS_REACT_ACT_ENVIRONMENT = true

test('shows only the available question and reports capacity failures without confirming a submission', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(activityFixtures.errors.busy, { status: 503 })))
  try {
    await act(async () => root.render(<Answer id="class" questions={['1（1）']} submissions={[]} refresh={() => {}} />))
    const input = host.querySelector('input')!
    input.value = '測試'
    await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    expect(host.querySelector('[role=alert]')?.textContent).toContain('目前作答人數較多')
    expect(host.textContent).not.toContain('已送出')
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
