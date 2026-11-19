import {randomUUID} from 'node:crypto'
import { randomBytes, scryptSync } from 'node:crypto'
import { expect, test } from 'vitest'
import { ClassroomDatabase } from '../../apps/server/src/db/writer'
import { createEntries } from '../../apps/server/src/http/bootstrap'
import { registerPrepareRoutes } from '../../apps/server/src/http/prepare-routes'
import type { GoogleSheets } from '../../apps/server/src/sheets/client'
import { registerImportRoutes } from '../../apps/server/src/sheets/import-route'
import { DesktopSheetsOAuth } from '../../apps/server/src/sheets/oauth'

test('valid import commits; failed replacement retains the prior questions; students cannot connect Google', async () => {
  const db = new ClassroomDatabase(':memory:')
  const salt = randomBytes(16)
  const passwordHash = `scrypt:${salt.toString('hex')}:${scryptSync('test-password', salt, 64).toString('hex')}`
  const oauth = new DesktopSheetsOAuth()
  const sheets = {
    async read() {
      return { sheetId: 1, cells: { B4: '題號', G4: '作答', B5: 1 }, merges: [] }
    },
  } as unknown as GoogleSheets
  const entries = createEntries({ teacherPort: 4173, studentPort: 4174, studentHost: '127.0.0.1' }, (apps) => {
    registerPrepareRoutes(apps, db, { username: 'teacher', passwordHash })
    registerImportRoutes(apps.teacher, db, oauth, sheets, 'test-unavailable.json')
  })
  try {
    const host = '127.0.0.1:4173'
    const headers = { host, origin: `http://${host}` }
    const login = await entries.teacher.inject({ method: 'POST', url: '/teacher/session', headers,
      payload: { username: 'teacher', password: 'test-password' } })
    const auth = { ...headers, cookie: `${login.cookies[0].name}=${login.cookies[0].value}` }
    const activity = await entries.teacher.inject({ method: 'POST', url: '/teacher/activities', headers: auth, payload: {name:'測試課堂',requestId:randomUUID()} })
    const postImport = (count: number) => entries.teacher.inject({ method: 'POST',
      url: `/teacher/activities/${activity.json().activityId}/import`, headers: auth,
      payload: { spreadsheetId: 'test-sheet', sheetName: '學習單', expectedCount: count } })
    expect((await postImport(1)).json()).toEqual({ questions: [{ questionNo: '1', cell: 'G5' }] })
    expect((await postImport(2)).statusCode).toBe(400)
    const [questions] = await db.execute([{ sql: 'SELECT question_no FROM question', mode: 'all' }])
    expect(questions).toEqual([{ question_no: '1' }])
    expect((await entries.student.inject({ method: 'POST', url: '/teacher/google/authorize',
      headers: { host: '127.0.0.1:4174' }, payload: {name:'測試課堂',requestId:randomUUID()} })).statusCode).toBe(403)
  } finally {
    await entries.close()
    await db.close()
  }
})
