// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { Clusters, type ClusterResult } from './teacher/Clusters'
import type { View } from './api/useActivityView'
;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const view: View = {
  phase: 'answer', questions: ['1', '2（1）'],
  groups: [{ id: 'g1', name: '甲', submissions: [] }, { id: 'g2', name: '乙', submissions: [] }, { id: 'g3', name: '丙', submissions: [] }],
  submissionVersions: [{ questionNo: '1', submissionRevision: 3 }, { questionNo: '2（1）', submissionRevision: 0 }],
}
const result = (extra: Partial<ClusterResult> = {}): ClusterResult => ({
  analysisVersion: 'cluster-v1', totalCount: 3, approximateComplete: true, reason: null,
  submissionRevision: 3, currentSubmissionRevision: 3, stale: false,
  exactGroups: [
    { normalized: 'photosynthesis', answers: [{ groupId: 'g1', answerText: 'Photosynthesis', receiptSeq: 1 }, { groupId: 'g2', answerText: ' photosynthesis ', receiptSeq: 2 }] },
    { normalized: 'photosynthesys', answers: [{ groupId: 'g3', answerText: 'photosynthesys', receiptSeq: 3 }] },
  ],
  suggestedGroups: [['photosynthesis', 'photosynthesys']],
  ...extra,
})
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function mount(v: View = view) {
  const el = document.createElement('div'), root = createRoot(el)
  await act(async () => root.render(<Clusters id="act-1" view={v}/>))
  const click = async () => act(async () => { el.querySelector('button')!.click() })
  return { el, root, click, rerender: (next: View) => act(async () => root.render(<Clusters id="act-1" view={next}/>)) }
}
afterEach(() => { vi.unstubAllGlobals() })

test('shows exact groups with group names and original text, similar suggestions, and calls the teacher API', async () => {
  const fetch = vi.fn().mockResolvedValue(json(result()))
  vi.stubGlobal('fetch', fetch)
  const { el, root, click } = await mount()
  try {
    await click()
    expect(fetch.mock.calls[0][0]).toBe('/teacher/activities/act-1/clusters?questionNo=1&match=similar')
    expect(el.textContent).toContain('共 3 份答案，2 種寫法')
    expect(el.textContent).toContain('甲：Photosynthesis；乙： photosynthesis ')
    expect(el.textContent).toContain('photosynthesis ／ photosynthesys')
    expect(el.textContent).not.toContain('判為答對')
    expect(el.querySelector('button')!.textContent).toBe('重新分析')
  } finally { await act(async () => root.unmount()) }
})

test('degraded approximate analysis and stale snapshots are shown separately', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(result({ approximateComplete: false, reason: 'too_many_answers', stale: true, currentSubmissionRevision: 4 }))))
  const { el, root, click } = await mount()
  try {
    await click()
    expect(el.textContent).toContain('答案超過 200 筆')
    expect(el.textContent).toContain('答案已更新，請重新分析')
    expect(el.textContent).not.toContain('相近答案建議')
  } finally { await act(async () => root.unmount()) }
})

test('a newer submission seen by polling marks the shown result as outdated', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(result())))
  const { el, root, click, rerender } = await mount()
  try {
    await click()
    expect(el.textContent).not.toContain('答案已更新')
    await rerender({ ...view, submissionVersions: [{ questionNo: '1', submissionRevision: 4 }] })
    expect(el.textContent).toContain('答案已更新，請重新分析')
  } finally { await act(async () => root.unmount()) }
})

test('a late response for a previous question never overwrites the current question', async () => {
  let resolveLate!: (r: Response) => void
  const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(r => { resolveLate = r }))
  vi.stubGlobal('fetch', fetch)
  const { el, root, click } = await mount()
  try {
    await click()
    const select = el.querySelector('select')!
    await act(async () => { select.value = '2（1）'; select.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => { resolveLate(json(result())) })
    expect(el.textContent).not.toContain('種寫法')
    expect(el.querySelector('button')!.textContent).toBe('分析答案')
  } finally { await act(async () => root.unmount()) }
})

test.each([[503, '分析正在處理'], [401, '請登入']])('server errors are shown without fake results: %s', async (status, message) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: `${message}，請稍後重新分析` }, status)))
  const { el, root, click } = await mount()
  try {
    await click()
    expect(el.querySelector('[role=alert]')?.textContent).toContain(message)
    expect(el.textContent).not.toContain('種寫法')
    expect(el.querySelector('button')!.disabled).toBe(false)
  } finally { await act(async () => root.unmount()) }
})
