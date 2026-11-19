// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, test, vi } from 'vitest'
import { TeacherResults } from './teacher/Results'

const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
env.IS_REACT_ACT_ENVIRONMENT = true

test('shows no response per question and reports uncertain Google write clearly', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ status: 'unknown' })))
  try {
    await act(async () => root.render(<TeacherResults id="a" results={[{ questionNo: '1', groupName: null, answerText: null }]} />))
    expect(host.textContent).toContain('無作答')
    await act(async () => host.querySelector('button')!.click())
    expect(host.textContent).toContain('待查核')
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
