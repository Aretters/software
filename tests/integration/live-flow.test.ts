import { expect, test } from 'vitest'
import { ReceiveQueue } from '../../apps/server/src/admission/fifo'
import { ClassroomDatabase } from '../../apps/server/src/db/writer'
import { tokenHash } from '../../apps/server/src/auth/session'
import { createEntries } from '../../apps/server/src/http/bootstrap'
import { registerLiveRoutes } from '../../apps/server/src/http/live-routes'
import { registerViewRoutes } from '../../apps/server/src/http/view-routes'

test('opens automatically visible phase, ranks group submissions and isolates student view and ETag', async () => {
  const db = new ClassroomDatabase(':memory:')
  const queue = new ReceiveQueue()
  const entries = createEntries({ teacherPort: 4173, studentPort: 4174, studentHost: '127.0.0.1' }, (apps) => {
    registerLiveRoutes(apps, db, queue)
    registerViewRoutes(apps, db)
  })
  const tokens = ['a', 'b', 'c'].map((letter) => letter.repeat(64))
  const request = (user: number, method: 'GET' | 'POST', route: string, payload?: object, etag?: string) => {
    const role = user === 0 ? 'teacher' : 'student'
    const host = role === 'teacher' ? '127.0.0.1:4173' : '127.0.0.1:4174'
    return entries[role].inject({
      method, url: `/${role}/activities/a/${route}`, payload,
      headers: { host, origin: `http://${host}`, cookie: `buzzer_${role}=${tokens[user]}`,
        ...(etag ? { 'if-none-match': etag } : {}) },
    })
  }
  try {
    await db.execute([{sql:"INSERT INTO teacher(id,display_name,username_normalized,username_display,credential_source,created_at) VALUES ('test-teacher','測試老師','test_teacher','test_teacher','environment',1)"}])
    await db.execute([
      { sql: "INSERT INTO activity(id,activity_code,owner_teacher_id) VALUES ('a','123456','test-teacher')" },
      { sql: "INSERT INTO activity_group VALUES ('a','g1','甲','甲'),('a','g2','乙','乙')" },
      { sql: "INSERT INTO question VALUES ('a','1','1',NULL,1,0,0,NULL)" },
      { sql: "INSERT INTO session VALUES (?,'teacher',?,NULL,NULL,'test-teacher'),(?,'student',?,'a','g1',NULL),(?,'student',?,'a','g2',NULL)",
        params: tokens.flatMap((token) => [tokenHash(token), Date.now() + 60000]) },
    ], true)
    expect((await request(2, 'GET', 'view')).json().phase).toBe('prepare')
    expect((await request(0, 'POST', 'start', {})).statusCode).toBe(200)
    const before = await request(2, 'GET', 'view')
    expect(before.json().phase).toBe('answer')
    expect((await request(1, 'POST', 'submissions', { questionNo: '1', answerText: '甲答案' })).statusCode).toBe(201)
    const notChanged = await request(2, 'GET', 'view', undefined, String(before.headers.etag))
    expect(notChanged.statusCode).toBe(304)
    const teacher = await request(0, 'GET', 'view')
    expect(teacher.json().groups[1]?.submissions.concat(teacher.json().groups[0]?.submissions))
      .toEqual(expect.arrayContaining([expect.objectContaining({ answerText: '甲答案' })]))
    expect((await request(1, 'POST', 'submissions', { questionNo: '1', answerText: '重覆' })).statusCode).toBe(409)
  } finally {
    await entries.close()
    await db.close()
  }
})
