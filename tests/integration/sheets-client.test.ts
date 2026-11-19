import { expect, test, vi } from 'vitest'
import { GoogleSheets } from '../../apps/server/src/sheets/client'
import { DesktopSheetsOAuth } from '../../apps/server/src/sheets/oauth'

test('reads grid offsets and merges, sends literal RAW values, and prevents calls to other sheets', async () => {
  const oauth = new DesktopSheetsOAuth()
  vi.spyOn(oauth, 'bearerToken', 'get').mockReturnValue('test-token')
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({
      sheets: [{ properties: { sheetId: 7, title: '學習單' },
        merges: [{ startRowIndex: 4, startColumnIndex: 6, endRowIndex: 5, endColumnIndex: 8 }],
        data: [{ startRow: 3, startColumn: 1, rowData: [{ values: [{ userEnteredValue: { stringValue: '題號' } }] }] }],
      }],
    }))
    .mockResolvedValueOnce(Response.json({}))
  const sheets = new GoogleSheets(oauth, 'test-sheet', fetch)
  await expect(sheets.read('other-sheet', '學習單')).rejects.toThrow('核准清單')
  expect(fetch).not.toHaveBeenCalled()
  expect(await sheets.read('test-sheet', '學習單')).toMatchObject({
    sheetId: 7, merges: ['G5:H5'], cells: { B4: '題號' },
  })
  await sheets.write('test-sheet', '學習單', [{ cell: 'G5', value: '=literal' }])
  expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toEqual({
    valueInputOption: 'RAW', data: [{ range: "'學習單'!G5", values: [['=literal']] }],
  })
})

test('expired OAuth prompts reauthorization and does not expose Google errors', async () => {
  const oauth = new DesktopSheetsOAuth()
  const bearer = vi.spyOn(oauth, 'bearerToken', 'get')
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
    Response.json({ message: 'private test value' }, { status: 401 }),
  )
  const sheets = new GoogleSheets(oauth, 'test-sheet', fetch)
  await expect(sheets.read('test-sheet', '學習單')).rejects.toThrow('先在老師電腦')
  expect(fetch).not.toHaveBeenCalled()
  bearer.mockReturnValue('test-token')
  await expect(sheets.read('test-sheet', '學習單')).rejects.toThrow('Google 授權已失效')
})

test.each([
  ['SERVICE_DISABLED', '尚未啟用 Google Sheets API'],
  ['ACCESS_TOKEN_SCOPE_INSUFFICIENT', '授權範圍不足'],
  ['IAM_PERMISSION_DENIED', '請確認授權帳號能直接開啟'],
])('explains Google 403 reason %s', async (reason, message) => {
  const oauth = new DesktopSheetsOAuth()
  vi.spyOn(oauth, 'bearerToken', 'get').mockReturnValue('test-token')
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
    error: { details: [{ reason }], message: 'private message' },
  }, { status: 403 }))
  const sheets = new GoogleSheets(oauth, 'test-sheet', fetch)
  await expect(sheets.read('test-sheet', '學習單')).rejects.toThrow(message)
})
