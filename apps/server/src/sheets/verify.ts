import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { GoogleSheets } from './client.ts'
import { parseGuidedNotes } from './import.ts'
import { DesktopSheetsOAuth } from './oauth.ts'

async function verify() {
  const allowed = process.env.SHEETS_ALLOWED_SPREADSHEET_IDS ?? ''
  const configured = allowed.split(',').map((value) => value.trim()).filter(Boolean)
  const args = process.argv.slice(2)
  const manual = args.includes('--manual')
  const explicit = args.filter((argument) => argument !== '--manual')
  const inputs = (explicit.length ? explicit : configured).map((value) => {
    const id = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:[/?#]|$)/.exec(value)?.[1] ?? value
    if (!/^[\w-]{1,128}$/.test(id)) throw new Error('請提供有效的試算表 ID 或連結')
    return id
  })
  if (inputs.length !== 2 || new Set(inputs).size !== 2 ||
      inputs.some((id) => !configured.includes(id))) {
    throw new Error('請提供兩個不同的試算表，並將兩個 ID 加入 SHEETS_ALLOWED_SPREADSHEET_IDS')
  }
  const tab = process.env.SHEETS_VERIFY_TAB ?? '學習單'
  const baselinePath = new URL('../../../../tests/fixtures/guided-notes/expected-mapping.json', import.meta.url)
  const baseline = JSON.parse(await readFile(baselinePath, 'utf8')) as {
    layouts: { name: string; expectedTargets: Record<string, string> }[]
  }
  const auth = new DesktopSheetsOAuth()
  console.log('請在系統瀏覽器使用有測試表編輯權限的 Google 帳號授權。')
  await auth.authorizeFromFile(
    resolve(process.env.SHEETS_OAUTH_CLIENT_PATH ?? 'credentials/google-oauth-client.json'),
    manual ? async (url) => {
      console.log('保持此視窗開啟，在同一台電腦的瀏覽器貼上以下一次性授權網址：')
      console.log(url.toString())
    } : undefined,
  )
  const sheets = new GoogleSheets(auth, allowed)
  const seen = new Set<string>()
  for (const [index, id] of inputs.entries()) {
    const grid = await sheets.read(id, tab).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : '讀取試算表失敗'
      throw new Error(`第 ${index + 1} 份試算表：${message}`)
    })
    const { questions } = parseGuidedNotes(grid, 6)
    const layout = baseline.layouts.find(({ expectedTargets }) =>
      Object.keys(expectedTargets).length === questions.length &&
      questions.every(({ questionNo, cell }) => expectedTargets[questionNo] === cell))
    if (!layout || seen.has(layout.name)) throw new Error(`第 ${index + 1} 份試算表的題號或答案格與基線不符`)
    seen.add(layout.name)
    console.log(`${layout.name}：6 個答案格核對通過`)
  }
}

verify().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Google 試算表核對失敗')
  process.exitCode = 1
})
