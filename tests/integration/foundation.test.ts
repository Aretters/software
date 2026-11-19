import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { ClassroomDatabase } from '../../apps/server/src/db/writer'
import { createEntries } from '../../apps/server/src/http/bootstrap'

test('database uses WAL, rolls back failed transactions and freezes groups', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'buzzer-db-'))
  const db = new ClassroomDatabase(join(dir, 'test.sqlite'))
  try {
    const [journal] = await db.execute([{ sql: 'PRAGMA journal_mode', mode: 'get' }])
    expect(journal).toEqual({ journal_mode: 'wal' })
    await db.execute([{sql:"INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES ('test-teacher','測試老師','test_teacher','test_teacher','environment',1)"}])
    await db.execute([{ sql: "INSERT INTO activity(id, activity_code,owner_teacher_id) VALUES ('a', '012345','test-teacher')" }])
    await expect(db.execute([
      { sql: "INSERT INTO activity_group VALUES ('a', '1', '甲', '甲')" },
      { sql: "INSERT INTO activity_group VALUES ('a', '2', '甲', '甲')" },
    ], true)).rejects.toThrow('SQLITE_CONSTRAINT')
    const [groups] = await db.execute([{ sql: 'SELECT * FROM activity_group', mode: 'all' }])
    expect(groups).toEqual([])
    await expect(db.execute([{ sql: "UPDATE activity SET phase = 'results' WHERE id = 'a'" }])).rejects.toThrow()
    await db.execute([{ sql: "UPDATE activity SET phase = 'answer' WHERE id = 'a'" }])
    await expect(db.execute([{ sql: "INSERT INTO activity_group VALUES ('a', '1', '甲', '甲')" }])).rejects.toThrow()
  } finally {
    await db.close()
    await rm(dir, { recursive: true, force: true })
  }
})

test('entry isolates roles, checks host and origin, accepts same-origin JSON', async () => {
  const entries = createEntries({ teacherPort: 4173, studentPort: 4174, studentHost: '127.0.0.1' }, ({ teacher }) => {
    teacher.post('/teacher/check', async () => ({ ok: true }))
  })
  try {
    const headers = { host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173' }
    const request = { method: 'POST' as const, url: '/teacher/check', headers, payload: {} }
    expect((await entries.teacher.inject(request)).json()).toEqual({ ok: true })
    expect((await entries.teacher.inject({ ...request, headers: { ...headers, origin: 'http://localhost' } })).statusCode).toBe(403)
    expect((await entries.student.inject({ ...request, headers: { host: '127.0.0.1:4174' } })).statusCode).toBe(403)
    expect((await entries.teacher.inject({ ...request, headers: { ...headers, host: 'localhost:4173' } })).statusCode).toBe(403)
    expect((await entries.teacher.inject({ ...request, headers: { ...headers, 'content-type': 'text/plain' }, payload: 'abc' })).statusCode).toBe(415)
  } finally {
    await entries.close()
  }
})
