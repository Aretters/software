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

/** `{{Q:題號}}` answer-cell markers (OpenSpec parity): 1 for a single question, 1.1 / 1（1） for a group member. */
function markerQuestions(grid: Grid) {
  const cells = Object.entries(grid.cells).filter(([, value]) => String(value ?? '').includes('{{Q'))
  if (!cells.length) return undefined
  const questions: Question[] = []
  const seen = new Set<string>()
  for (const [address, value] of cells) {
    const match = /^\{\{Q:([1-9]\d*)(?:(?:[.．]|（|\()([1-9]\d*)[）)]?)?\}\}$/.exec(String(value).trim())
    if (!match) throw new Error(`答案格標記格式不正確：${address}（應為 {{Q:題號}}）`)
    const [mainNo, subNo] = [match[1], match[2] ?? null]
    const questionNo = subNo ? `${mainNo}（${subNo}）` : mainNo
    if (seen.has(questionNo)) throw new Error(`答案格標記重複：${questionNo}`)
    if (grid.formulaCells?.includes(address)) throw new Error(`題號 ${questionNo} 的答案格含有公式`)
    seen.add(questionNo)
    const { row, col } = point(address)
    questions.push({ questionNo, mainNo, subNo, row, col, cell: address, baseline: value })
  }
  const mains = new Map<string, Question[]>()
  for (const q of questions) mains.set(q.mainNo, [...(mains.get(q.mainNo) ?? []), q])
  for (const [main, members] of mains) if (members.length > 1 && members.some(q => !q.subNo) || members.length === 1 && members[0].subNo) throw new Error(`題組 ${main} 的標記不完整：題組須全部使用子題號，單題不可加子題號`)
  return questions.sort((a, b) => Number(a.mainNo) - Number(b.mainNo) || Number(a.subNo ?? 0) - Number(b.subNo ?? 0))
}

/** expectedCount null (preview) skips only the count comparison; every layout check still applies. */
export function parseGuidedNotes(grid: Grid, expectedCount: number | null) {
  if (expectedCount !== null && (!Number.isInteger(expectedCount) || expectedCount < 1 || expectedCount > 100)) {
    throw new Error('請輸入 1 至 100 的預期題數')
  }
  const marked = markerQuestions(grid)
  if (marked) {
    if (expectedCount !== null && marked.length !== expectedCount) throw new Error(`預期 ${expectedCount} 題，實際找到 ${marked.length} 題`)
    const fingerprint = createHash('sha256').update(JSON.stringify({ sheetId: grid.sheetId, layout: 'markers', merges: [...grid.merges].sort(), questions: marked })).digest('hex')
    return { questions: marked, fingerprint }
  }
  const markers = Object.entries(grid.cells)
  const headers = (label: string) => markers.filter(([, value]) => String(value).trim() === label)
    .map(([address]) => point(address))
  // The answer column may be headed 作答 or 答案 (OpenSpec parity).
  const layouts = headers('題號').flatMap((number) => [...headers('作答'), ...headers('答案')]
    .filter((answer) => number.row === answer.row && number.col < answer.col)
    .map((answer) => ({ number, answer })))
  if (layouts.length !== 1) throw new Error('找不到唯一的「題號」和「作答」（或「答案」）表頭，也沒有 {{Q:題號}} 標記')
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
  if (expectedCount !== null && questions.length !== expectedCount) throw new Error(`預期 ${expectedCount} 題，實際找到 ${questions.length} 題`)
  const fingerprint = createHash('sha256').update(JSON.stringify({
    sheetId: grid.sheetId, layout: layouts[0], merges: [...grid.merges].sort(), questions,
  })).digest('hex')
  return { questions, fingerprint }
}

/** Extract optional literal text without participating in the writeback fingerprint. */
export function readQuestionText(grid: Grid, questions: Question[]) {
  const headers = Object.entries(grid.cells).map(([cell, value]) => ({
    ...point(cell), label: typeof value === 'string' && !grid.formulaCells?.includes(cell) ? value.trim() : '',
  }))
  const layout = headers.filter(h => h.label === '題號').flatMap(number =>
    headers.filter(h => h.row === number.row && h.col > number.col && ['作答','答案'].includes(h.label))
      .map(answer => ({number, answer})))
    .filter(({number,answer}) => questions.every(q => q.row > number.row && q.col >= answer.col))
  const merges = grid.merges.map(range => {
    const [first,last] = range.split(':')
    return {from:point(first),to:point(last)}
  })
  const table = layout.length === 1 ? layout[0] : undefined
  const columns = table ? headers.filter(h => h.row === table.number.row &&
    h.col > table.number.col && h.col < table.answer.col && ['題目','題文','題目內容'].includes(h.label)) : []
  const shared = table ? headers.filter(h => h.row===table.number.row && h.col>table.number.col &&
    h.col<table.answer.col && h.label==='共用題幹') : []
  return questions.map(q => {
    const result = (status:string, content:string|null=null) => ({questionNo:q.questionNo,content,status})
    if(layout.length>1 || columns.length>1 || q.subNo && shared.length>1)return result('ambiguous')
    if(!table || !columns.length)return result('no-header')
    const col = columns[0].col
    const area = merges.find(m => contains(m,q.row,col))
    // Multi-row text must belong entirely to this same group, with one child on each row.
    const members = questions.filter(other => other.mainNo === q.mainNo)
    const groupArea = area && area.to.row > area.from.row
    if(area && (area.from.col !== col || area.to.col >= table.answer.col ||
      headers.some(h=>h.row===table.number.row&&h.col>col&&h.col<=area.to.col&&h.label) ||
      groupArea && (!q.subNo || members.length!==area.to.row-area.from.row+1 ||
        !members.every(member=>contains(area,member.row,col)))))return result('ambiguous')
    if(String(grid.cells[cellAddress(q.row,table.number.col)]??'').trim()!==q.mainNo &&
      !(q.subNo && merges.some(m=>contains(m,q.row,table.number.col)&&m.from.col===table.number.col&&
        String(grid.cells[cellAddress(m.from.row,m.from.col)]??'').trim()===q.mainNo)))return result('ambiguous')
    const source = cellAddress(area?.from.row ?? q.row,col)
    const value = grid.cells[source]
    if(grid.formulaCells?.includes(source) || value!=null&&typeof value!=='string')return result('unsupported')
    let stem = ''
    if(q.subNo && shared.length===1){
      const stemCol=shared[0].col
      const scope=merges.find(m=>contains(m,q.row,stemCol))
      const start=Math.min(...members.map(member=>member.row))
      const address=cellAddress(start,stemCol)
      const raw=grid.cells[address]
      if(scope && (scope.from.col!==stemCol || scope.to.col!==stemCol || scope.from.row!==start ||
        scope.to.row!==Math.max(...members.map(member=>member.row))))return result('ambiguous')
      if(members.some(member=>member.row!==start && grid.cells[cellAddress(member.row,stemCol)]!=null &&
        grid.cells[cellAddress(member.row,stemCol)]!==''))return result('ambiguous')
      if(grid.formulaCells?.includes(address) || raw!=null && typeof raw!=='string')return result('unsupported')
      stem=typeof raw==='string'?raw.trim():''
    }
    // Clarification Q2 (012): keep line breaks, trim each line, and remove invisible control characters.
    const invisible=new RegExp("[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060\uFEFF]","g")
    const clean=(text:string)=>text.replace(invisible,'').split('\n').map(line=>line.trim()).join('\n').trim()
    const content = [...new Set([stem,typeof value==='string'?clean(value):''].map(clean).filter(Boolean))].join('\n')
    if(!content)return result('blank')
    if(Array.from(content).length>2000)return result('too-long')
    return result('recognized',content)
  })
}
