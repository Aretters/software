import { expect, test, vi } from 'vitest'
import { exportAnswers, type ExportSource, type ExportQuestion } from '../../apps/server/src/sheets/export'
import { parseGuidedNotes, type Grid } from '../../apps/server/src/sheets/import'

const title = '學習單'
function example(row: number) {
  const grid: Grid = { sheetId: 1, cells: { B2: '題號', G2: '作答',
    ['B' + row]: 1, ['G' + row]: '（1）', ['G' + (row + 1)]: '（2）' },
    merges: ['G2:H2', 'B' + row + ':B' + (row + 1)] }
  const parsed = parseGuidedNotes(grid, 2)
  const questions: ExportQuestion[] = parsed.questions.map((q, i) => ({ cell: q.cell, baseline: q.baseline, answer: i ? null : '=字面答案' }))
  const source: ExportSource = { spreadsheetId: 'test-sheet', sheetTitle: title, sheetId: 1, fingerprint: parsed.fingerprint, questions }
  return { grid, source }
}

test('writes only the intended merged-layout target and confirms by reading back', async () => {
  const { grid, source } = example(5)
  const write = vi.fn(async (_id, _sheet, targets: { cell: string; value: string }[]) => {
    for (const entry of targets) grid.cells[entry.cell] = entry.value
  })
  const client = { read: async () => grid, write }
  expect(await exportAnswers(client, source)).toBe('success')
  expect(write).toHaveBeenCalledWith('test-sheet', title, [{ cell: 'H5', value: '=字面答案' }])
  expect(grid.cells.G5).toBe('（1）')
  expect(grid.cells.H6).toBeUndefined()
  expect(await exportAnswers(client, source, true)).toBe('success')
  expect(write).toHaveBeenCalledTimes(1)
})

test('declines a changed baseline and checks an uncertain result before retry', async () => {
  const { grid, source } = example(8)
  const write = vi.fn(async () => {
    grid.cells.H8 = '=字面答案'
    throw new Error('timeout')
  })
  const client = { read: async () => grid, write }
  grid.cells.H8 = '已編輯'
  await expect(exportAnswers(client, source)).rejects.toThrow('不一致')
  expect(write).not.toHaveBeenCalled()
  delete grid.cells.H8
  expect(await exportAnswers(client, source)).toBe('success')
  expect(write).toHaveBeenCalledTimes(1)
})
