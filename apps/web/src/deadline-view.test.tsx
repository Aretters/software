// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { Countdown, formatRemaining } from './Countdown'
import { TimerSetting } from './teacher/TimerSetting'
;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function render(node: React.ReactNode) {
  const el = document.createElement('div'), root = createRoot(el)
  await act(async () => root.render(node))
  return { el, root, unmount: () => act(async () => root.unmount()) }
}

test('formats remaining time and rounds partial seconds up', () => {
  expect(formatRemaining(61_000)).toBe('1:01')
  expect(formatRemaining(1)).toBe('0:01')
  expect(formatRemaining(0)).toBe('0:00')
  expect(formatRemaining(-500)).toBe('0:00')
  expect(formatRemaining(3_600_000)).toBe('60:00')
})

test('countdown uses the server clock, not the device clock, and reports time up without ending locally', async () => {
  // 裝置時間比伺服器快 10 分鐘；倒數仍應依伺服器時間計算。
  vi.spyOn(Date, 'now').mockReturnValue(10_000_000 + 600_000)
  const sync = { epoch: 10_000_000, monotonic: performance.now() }
  const { el, unmount } = await render(<Countdown deadlineAt={10_000_000 + 90_000} timeSync={sync}/>)
  try {
    expect(el.textContent).toMatch(/剩餘時間 1:(30|29)/)
  } finally { await unmount() }
  const done = await render(<Countdown deadlineAt={10_000_000 - 1} timeSync={sync}/>)
  try {
    expect(done.el.textContent).toBe('時間到，系統正在結束活動…')
  } finally { await done.unmount() }
})

test('no deadline renders nothing', async () => {
  const { el, unmount } = await render(<Countdown deadlineAt={null}/>)
  try { expect(el.innerHTML).toBe('') } finally { await unmount() }
})

test.each([['', null], ['60', 60], ['3600', 3600]])('timer setting sends %j as %j', async (input, expected) => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ durationSeconds: expected }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fetch)
  const { el, unmount } = await render(<TimerSetting id="act-1" durationSeconds={null}/>)
  try {
    el.querySelector('input')!.value = input
    await act(async () => { el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    expect(fetch.mock.calls[0][0]).toBe('/teacher/activities/act-1/timer')
    expect(fetch.mock.calls[0][1].method).toBe('PUT')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ durationSeconds: expected, expectedRevision: 0, requestId: expect.any(String) })
    expect(el.querySelector('[role=status]')?.textContent).toContain(expected === null ? '不計時' : `${expected} 秒`)
  } finally { await unmount() }
})

test.each(['0', '3601', '1.5', '-3'])('timer setting rejects %s before calling the server', async input => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const { el, unmount } = await render(<TimerSetting id="act-1" durationSeconds={30}/>)
  try {
    expect(el.textContent).toContain('目前：30 秒')
    el.querySelector('input')!.value = input
    await act(async () => { el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    expect(fetch).not.toHaveBeenCalled()
    expect(el.querySelector('[role=alert]')?.textContent).toContain('1 至 3600')
  } finally { await unmount() }
})

test('server rejection after start is shown to the teacher', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: '只能在活動開始前設定倒數' }), { status: 409, headers: { 'Content-Type': 'application/json' } })))
  const { el, unmount } = await render(<TimerSetting id="act-1" durationSeconds={null}/>)
  try {
    el.querySelector('input')!.value = '90'
    await act(async () => { el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    expect(el.querySelector('[role=alert]')?.textContent).toContain('只能在活動開始前設定倒數')
  } finally { await unmount() }
})
