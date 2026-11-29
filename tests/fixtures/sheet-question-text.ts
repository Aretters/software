import type {Grid} from '../../apps/server/src/sheets/import'

export function textGrid(grouped = false): Grid {
  const cells: Grid['cells'] = { A1:'題號', B1:'題目內容', D1:'作答', A2:1, B2:'題文第一行\n第二行' }
  if (!grouped) return {sheetId:1,cells,merges:[]}
  return {sheetId:1,cells:{...cells,D2:'（1）',D3:'（2）'},merges:['A2:A3','B2:B3','D1:E1']}
}

// 012 T002: six single questions in worksheet order, with a question-text column, and a legacy table without one.
export function sixSingles(withText = true): Grid {
  const cells: Grid['cells'] = { B4:'題號', D4:'作答' }
  const rows = [5, 7, 9, 11, 13, 15]
  rows.forEach((row, index) => {
    cells[`B${row}`] = index + 1
    cells[`D${row}`] = ''; if (withText) cells[`C${row}`] = `第 ${index + 1} 題題文`
  })
  if (withText) cells.C4 = '題目內容'
  return {sheetId: 7, cells, merges: []}
}

/** Expected mapping row: question number, main/sub number, order, source sheet id, target answer cell and its original value. */
export type ExpectedMapping = { questionNo: string; mainNo: string; subNo: string | null; order: number; sheetId: number; cell: string; baseline: string | number | boolean | null }
const row = (order: number, sheetId: number, questionNo: string, cell: string, baseline: ExpectedMapping['baseline'] = null): ExpectedMapping => {
  const [, mainNo, subNo] = /^(\d+)(?:（(\d+)）)?$/.exec(questionNo)!
  return { questionNo, mainNo, subNo: subNo ?? null, order, sheetId, cell, baseline }
}

// 012 T002: two groups (shared stem plus independent children) and four singles, text between 題號 and 作答.
export function groupedTemplate(): Grid {
  const cells: Grid['cells'] = { B4: '題號', C4: '共用題幹', D4: '題目內容', G4: '作答' }
  for (const [r, no, stem, kids] of [[5, 1, '閱讀 A\n第二行', ['A 小題一', 'A 小題二']], [8, 2, '閱讀 B', ['B 小題一', 'B 小題二']]] as const) {
    cells['B' + r] = no
    cells['C' + r] = stem
    kids.forEach((kid, i) => { cells['D' + (r + i)] = kid; cells['G' + (r + i)] = `（${i + 1}）` })
  }
  ;[11, 13, 15, 17].forEach((r, i) => { cells['B' + r] = i + 3; cells['D' + r] = `第 ${i + 3} 題題文` })
  return { sheetId: 3, cells, merges: ['G4:H4', 'B5:B6', 'C5:C6', 'B8:B9', 'C8:C9', ...[11, 13, 15, 17].map(r => `G${r}:H${r}`)] }
}
export const groupedTemplateMapping: ExpectedMapping[] = [
  row(0, 3, '1（1）', 'H5'), row(1, 3, '1（2）', 'H6'), row(2, 3, '2（1）', 'H8'), row(3, 3, '2（2）', 'H9'),
  row(4, 3, '3', 'G11'), row(5, 3, '4', 'G13'), row(6, 3, '5', 'G15'), row(7, 3, '6', 'G17'),
]
export const groupedTemplateTexts = ['閱讀 A\n第二行\nA 小題一', '閱讀 A\n第二行\nA 小題二', '閱讀 B\nB 小題一', '閱讀 B\nB 小題二', '第 3 題題文', '第 4 題題文', '第 5 題題文', '第 6 題題文']

export const sixSinglesMapping: ExpectedMapping[] = [5, 7, 9, 11, 13, 15].map((r, i) => row(i, 7, String(i + 1), 'D' + r, ''))
export const sixSinglesTexts = [1, 2, 3, 4, 5, 6].map(n => `第 ${n} 題題文`)

/** `{{Q:題號}}` marker layout: one single, then a group whose children share a merged number cell. */
export function markerTemplate(): Grid {
  return {
    sheetId: 4, merges: ['A3:A4'],
    cells: { A1: '題號', B1: '題目內容', C1: '答案', A2: 1, B2: '單題', C2: '{{Q:1}}', A3: 2, B3: '子題一', C3: '{{Q:2（1）}}', B4: '子題二', C4: '{{Q:2（2）}}' },
  }
}
export const markerTemplateMapping: ExpectedMapping[] = [
  row(0, 4, '1', 'C2', '{{Q:1}}'), row(1, 4, '2（1）', 'C3', '{{Q:2（1）}}'), row(2, 4, '2（2）', 'C4', '{{Q:2（2）}}'),
]
export const markerTemplateTexts = ['單題', '子題一', '子題二']

/** Legacy table: the six answer cells only, no question-text column. */
export const legacyTable = (): Grid => sixSingles(false)

/** Text-only edits after a preview: the answer layout, targets and baselines stay exactly the same. */
export function withChangedText(grid: Grid, cell = 'C5', text = '預覽後改的題文'): Grid {
  const copy = structuredClone(grid)
  copy.cells[cell] = text
  return copy
}
