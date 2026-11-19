import { createHash } from 'node:crypto'

type CellValue = string | number | boolean | null
export type Grid = { sheetId: number; cells: Record<string, CellValue>; merges: string[]; formulaCells?: string[] }
type Point = { row: number; col: number }
type Merge = { from: Point; to: Point }
type Question = Point & {
  questionNo: string
  mainNo: string
  subNo: string | null
  cell: string
  baseline: CellValue
}

export function cellAddress(row: number, col: number) {
  let label = ''
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label
  }
  return label + String(row + 1)
}

function point(address: string): Point {
  const parts = /^([A-Z]+)([1-9]\d*)$/.exec(address)
  if (!parts) throw new Error('無法辨識工作表座標')
  let col = 0
  for (const letter of parts[1]) col = col * 26 + letter.charCodeAt(0) - 64
  return { row: Number(parts[2]) - 1, col: col - 1 }
}

function contains(merge: Merge, row: number, col: number) {
  return row >= merge.from.row && row <= merge.to.row && col >= merge.from.col && col <= merge.to.col
}

function positive(value: CellValue | undefined) {
  const candidate = String(value ?? '').trim()
  return /^[1-9]\d*$/.test(candidate) ? candidate : undefined
}

export function parseGuidedNotes(grid: Grid, expectedCount: number) {
  if (!Number.isInteger(expectedCount) || expectedCount < 1 || expectedCount > 500) {
    throw new Error('請輸入 1 至 500 的預期題數')
  }
  const markers = Object.entries(grid.cells)
  const headers = (label: string) => markers.filter(([, value]) => String(value).trim() === label)
    .map(([address]) => point(address))
  const layouts = headers('題號').flatMap((number) => headers('作答')
    .filter((answer) => number.row === answer.row && number.col < answer.col)
    .map((answer) => ({ number, answer })))
  if (layouts.length !== 1) throw new Error('找不到唯一的「題號」和「作答」表頭')
  const [{ number, answer }] = layouts
  const merges = grid.merges.map((range) => {
    const [first, last] = range.split(':')
    return { from: point(first), to: point(last) }
  })
  const answerHeader = merges.find((merge) => contains(merge, answer.row, answer.col))
  const answerEnd = answerHeader?.to.col ?? answer.col
  const read = (row: number, col: number) => grid.cells[cellAddress(row, col)] ?? null
  const questions: Question[] = []
  const identities = new Set<string>()
  const targets = new Set<string>()

  function add(mainNo: string, subNo: string | null, row: number, col: number) {
    const questionNo = subNo ? `${mainNo}（${subNo}）` : mainNo
    const cell = cellAddress(row, col)
    if (grid.formulaCells?.includes(cell)) throw new Error(`題號 ${questionNo} 的答案格含有公式`)
    if (identities.has(questionNo) || targets.has(cell)) throw new Error(`題號或答案格重複：${questionNo}`)
    identities.add(questionNo)
    targets.add(cell)
    questions.push({ questionNo, mainNo, subNo, row, col, cell, baseline: read(row, col) })
  }

  const numberRows = markers.map(([address, value]) => ({ ...point(address), value }))
    .filter(({ row, col, value }) => row > number.row && col === number.col && value !== '' && value !== null)
    .sort((a, b) => a.row - b.row)
  const mainNumbers = new Set<string>()
  for (const { row, value } of numberRows) {
    const main = positive(value)
    if (!main) throw new Error(`無效題號：${cellAddress(row, number.col)}`)
    if (mainNumbers.has(main)) throw new Error(`主題號重複：${main}`)
    mainNumbers.add(main)
    const scope = merges.find((merge) => merge.from.row === row && contains(merge, row, number.col))
    if (scope && scope.to.row > row) {
      for (let subRow = row; subRow <= scope.to.row; subRow++) {
        const sub = /^（([1-9]\d*)）$/.exec(String(read(subRow, answer.col) ?? '').trim())
        const target = answer.col + 1
        const overlaps = merges.some((merge) => contains(merge, subRow, target))
        if (!sub || target !== answerEnd || overlaps) throw new Error(`無法定位題組 ${main} 的子題答案格`)
        add(main, sub[1], subRow, target)
      }
      continue
    }
    const target = merges.find((merge) => merge.from.row === row && merge.to.row === row &&
      merge.from.col === answer.col && merge.to.col === answerEnd)
    if (answerEnd > answer.col && !target) throw new Error(`無法定位題號 ${main} 的合併答案格`)
    add(main, null, row, answer.col)
  }
  if (questions.length !== expectedCount) throw new Error(`預期 ${expectedCount} 題，實際找到 ${questions.length} 題`)
  const fingerprint = createHash('sha256').update(JSON.stringify({
    sheetId: grid.sheetId, layout: layouts[0], merges: [...grid.merges].sort(), questions,
  })).digest('hex')
  return { questions, fingerprint }
}
