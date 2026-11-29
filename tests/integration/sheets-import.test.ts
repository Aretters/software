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

// 012 T004: question text for the six-question template, grouped questions with merged cells, and marker layouts.
import { readQuestionText } from '../../apps/server/src/sheets/import'

import { groupedTemplate as textTemplate, groupedTemplateMapping, groupedTemplateTexts, sixSingles, sixSinglesMapping, sixSinglesTexts, markerTemplate, markerTemplateMapping, markerTemplateTexts, legacyTable, withChangedText, type ExpectedMapping } from '../fixtures/sheet-question-text'

const texts = (grid: Grid, count = 8) => readQuestionText(grid, parseGuidedNotes(grid, count).questions)

test('grouped merged cells give each child its shared stem plus its own text, singles their own text', () => {
  const grid = textTemplate()
  const parsed = parseGuidedNotes(grid, 8)
  expect(parsed.questions.map(q => q.questionNo)).toEqual(['1（1）', '1（2）', '2（1）', '2（2）', '3', '4', '5', '6'])
  expect(parsed.questions.map(q => q.cell)).toEqual(['H5', 'H6', 'H8', 'H9', 'G11', 'G13', 'G15', 'G17'])
  // Inner line breaks of the shared stem are kept.
  expect(texts(grid).map(t => t.content)).toEqual([
    '閱讀 A\n第二行\nA 小題一', '閱讀 A\n第二行\nA 小題二', '閱讀 B\nB 小題一', '閱讀 B\nB 小題二',
    '第 3 題題文', '第 4 題題文', '第 5 題題文', '第 6 題題文'])
  expect(texts(grid).every(t => t.status === 'recognized')).toBe(true)
})

test('the combined stem and child text must fit the existing 2000 character limit', () => {
  const fits = textTemplate()
  fits.cells.C8 = '字'.repeat(1500)
  fits.cells.D8 = '字'.repeat(499)
  expect(texts(fits)[2]).toMatchObject({ status: 'recognized' })
  expect(Array.from(texts(fits)[2].content!).length).toBe(2000)
  const over = textTemplate()
  over.cells.C8 = '字'.repeat(1500)
  over.cells.D8 = '字'.repeat(500)
  expect(texts(over)[2]).toMatchObject({ status: 'too-long', content: null })
  // The sibling child stays recognized, and the answer layout is unchanged.
  expect(texts(over)[3].status).toBe('recognized')
  expect(parseGuidedNotes(over, 8).fingerprint).toBe(parseGuidedNotes(textTemplate(), 8).fingerprint)
})

test('answer cells, an explicit correct answer and a reference answer area are never question text', () => {
  const grid = textTemplate()
  Object.assign(grid.cells, { E4: '正解', F4: '參考答案', E11: '標準答案不是題文', F11: '參考內容不是題文', G11: '同學答案' })
  const [, , , , single] = texts(grid)
  expect(single).toMatchObject({ status: 'recognized', content: '第 3 題題文' })
  // With no 題目內容 column at all, those columns do not stand in for the text.
  const bare = textTemplate()
  delete bare.cells.D4
  Object.assign(bare.cells, { E4: '正解', E11: '標準答案不是題文' })
  expect(texts(bare).every(t => t.status === 'no-header' && t.content === null)).toBe(true)
})

test('marker layouts keep every answer cell and read text for single questions and group children', () => {
  const grid: Grid = {
    sheetId: 4, merges: ['A3:A4'],
    cells: { A1: '題號', B1: '題目內容', C1: '答案', A2: 1, B2: '單題', C2: '{{Q:1}}', A3: 2, B3: '子題一', C3: '{{Q:2（1）}}', B4: '子題二', C4: '{{Q:2（2）}}' },
  }
  const parsed = parseGuidedNotes(grid, 3)
  expect(parsed.questions.map(q => [q.questionNo, q.cell])).toEqual([['1', 'C2'], ['2（1）', 'C3'], ['2（2）', 'C4']])
  expect(readQuestionText(grid, parsed.questions).map(t => t.content)).toEqual(['單題', '子題一', '子題二'])
})

// 012 T002: the shared fixtures pin number, main/sub number, order, sheet id, target cell, original value and text.
const mappingOf = (grid: Grid, count: number): ExpectedMapping[] =>
  parseGuidedNotes(grid, count).questions.map((q, order) => ({ questionNo: q.questionNo, mainNo: q.mainNo, subNo: q.subNo, order, sheetId: grid.sheetId, cell: q.cell, baseline: q.baseline as ExpectedMapping['baseline'] }))

test.each([
  ['grouped template', textTemplate, 8, groupedTemplateMapping, groupedTemplateTexts],
  ['six singles', () => sixSingles(true), 6, sixSinglesMapping, sixSinglesTexts],
  ['marker template', markerTemplate, 3, markerTemplateMapping, markerTemplateTexts],
])('fixture %s pins its mapping and text', (_name, build, count, mapping, expectedTexts) => {
  const grid = build()
  expect(mappingOf(grid, count)).toEqual(mapping)
  expect(texts(grid, count).map(t => t.content)).toEqual(expectedTexts)
})

test('the legacy table keeps the six mappings without text, and a text-only edit never moves a mapping', () => {
  expect(mappingOf(legacyTable(), 6)).toEqual(sixSinglesMapping)
  expect(texts(legacyTable(), 6).every(t => t.content === null)).toBe(true)
  const edited = withChangedText(sixSingles(true), 'C5')
  expect(mappingOf(edited, 6)).toEqual(sixSinglesMapping)
  expect(parseGuidedNotes(edited, 6).fingerprint).toBe(parseGuidedNotes(sixSingles(true), 6).fingerprint)
  expect(texts(edited, 6)[0].content).toBe('預覽後改的題文')
})
