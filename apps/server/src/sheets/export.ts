import { SheetsRequestError, type GoogleSheets } from './client.ts'
import { parseGuidedNotes, type Grid } from './import.ts'

export type ExportQuestion = {
  cell: string
  baseline: Grid['cells'][string]
  answer: string | null
}
export type ExportSource = {
  spreadsheetId: string
  sheetTitle: string
  sheetId: number
  fingerprint: string
  questions: ExportQuestion[]
}

export async function exportAnswers(client: Pick<GoogleSheets, 'read' | 'write'>, source: ExportSource, verifyBeforeRetry = false) {
  const read = () => client.read(source.spreadsheetId, source.sheetTitle)
  const before = await read()
  const targets = source.questions.flatMap((q) => q.answer === null ? [] : [{ cell: q.cell, value: q.answer }])
  const isBaseline = (grid: Grid) => source.questions.every((q) => (grid.cells[q.cell] ?? null) === q.baseline)
  const isWritten = (grid: Grid) => source.questions.every((q) => (grid.cells[q.cell] ?? null) === (q.answer ?? q.baseline))

  function validateLayout(grid: Grid) {
    const originalCells = { ...grid.cells }
    for (const q of source.questions) originalCells[q.cell] = q.baseline
    let fingerprint: string
    try { fingerprint = parseGuidedNotes({ ...grid, cells: originalCells }, source.questions.length).fingerprint }
    catch { throw new SheetsRequestError(409, '工作表版面不一致，請檢查原表') }
    if (grid.sheetId !== source.sheetId || fingerprint !== source.fingerprint) {
      throw new SheetsRequestError(409, '工作表版面不一致，請檢查原表')
    }
  }

  validateLayout(before)
  if (verifyBeforeRetry && isWritten(before)) return 'success'
  if (!isBaseline(before)) throw new SheetsRequestError(409, '答案格內容與匯入時不一致，請檢查原表')
  if (!targets.length) return 'success'
  if (verifyBeforeRetry) return 'unknown'

  try {
    await client.write(source.spreadsheetId, source.sheetTitle, targets)
  } catch (error) {
    if (error instanceof SheetsRequestError && error.status < 500) throw error
  }
  try {
    const after = await read()
    validateLayout(after)
    return isWritten(after) ? 'success' : 'unknown'
  } catch {
    return 'unknown'
  }
}
