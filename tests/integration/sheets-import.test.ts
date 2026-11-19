import { expect, test } from 'vitest'
import baselines from '../fixtures/guided-notes/expected-mapping.json'
import { parseGuidedNotes, type Grid } from '../../apps/server/src/sheets/import'

function single(): Grid {
  return {
    sheetId: 1,
    cells: { B4: '題號', G4: '作答', B5: 1, B7: 2, B9: 3, B11: 4, B13: 5, B15: 6 },
    merges: ['G4:H4', 'G5:H5', 'G7:H7', 'G9:H9', 'G11:H11', 'G13:H13', 'G15:H15'],
  }
}

function grouped(): Grid {
  return {
    sheetId: 2,
    cells: { B4: '題號', G4: '作答', B5: 1, G5: '（1）', G6: '（2）', B8: 2, G8: '（1）', G9: '（2）', B11: 3, B13: 4 },
    merges: ['G4:H4', 'B5:B6', 'B8:B9', 'G11:H11', 'G13:H13'],
  }
}

test.each([single, grouped])('matches all six template answers using layout signals', (grid) => {
  const worksheet = grid()
  const questions = parseGuidedNotes(worksheet, 6).questions
  expect(Object.fromEntries(questions.map((q) => [q.questionNo, q.cell]))).toEqual(
    baselines.layouts[worksheet.sheetId - 1].expectedTargets,
  )
})

test('uses header and merge coordinates from the sheet', () => {
  const questions = parseGuidedNotes({
    sheetId: 1, cells: { E14: '題號', H14: '作答', E15: 1 }, merges: ['H14:I14', 'H15:I15'],
  }, 1).questions
  expect(questions[0].cell).toBe('H15')
})

test('rejects duplicate subquestions, missing targets and incorrect expected count', () => {
  const repeated = grouped()
  repeated.cells.G6 = '（1）'
  expect(() => parseGuidedNotes(repeated, 6)).toThrow('1（1）')
  const missing = single()
  missing.merges.pop()
  expect(() => parseGuidedNotes(missing, 6)).toThrow('6')
  expect(() => parseGuidedNotes(grouped(), 4)).toThrow('6')
})
