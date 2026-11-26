import {seedHistoricalActivity} from '../fixtures/activity-history'
import {randomUUID} from 'node:crypto'
import { randomBytes, scryptSync } from 'node:crypto'
import { expect, test } from 'vitest'
import { ClassroomDatabase } from '../../apps/server/src/db/writer'
import { createEntries } from '../../apps/server/src/http/bootstrap'
import { registerPrepareRoutes } from '../../apps/server/src/http/prepare-routes'

test('only authenticated teachers create activities; simultaneous same-name joins use one group', async () => {
  const db = new ClassroomDatabase(':memory:')
  const salt = randomBytes(16)
  const passwordHash = `scrypt:${salt.toString('hex')}:${scryptSync('test-password', salt, 64).toString('hex')}`
  const entries = createEntries({ teacherPort: 4173, studentPort: 4174, studentHost: '127.0.0.1' }, (apps) =>
    registerPrepareRoutes(apps, db, { username: 'teacher', passwordHash }))
  const post = (role: 'teacher' | 'student', url: string, payload: object, cookie?: string) => {
    const host = role === 'teacher' ? '127.0.0.1:4173' : '127.0.0.1:4174'
    return entries[role].inject({ method: 'POST', url, payload, headers: { host, origin: `http://${host}`, ...(cookie ? { cookie } : {}) } })
  }
  try {
    expect((await post('teacher', '/teacher/activities', {})).statusCode).toBe(401)
    expect((await post('student', '/teacher/activities', {})).statusCode).toBe(403)
    expect((await post('teacher', '/teacher/session', { username: 'teacher', password: 'wrong-password' })).statusCode).toBe(401)
    const login = await post('teacher', '/teacher/session', { username: 'teacher', password: 'test-password' })
    expect(login.statusCode).toBe(200)
    const cookie = login.cookies[0]
    expect(login.headers['set-cookie']).toContain('HttpOnly')
    const created = await post('teacher', '/teacher/activities', {name:'測試課堂',requestId:randomUUID()}, `${cookie.name}=${cookie.value}`)
    expect(created.statusCode).toBe(201)
    const { activityId, activityCode } = await seedHistoricalActivity(db,`${cookie.name}=${cookie.value}`,{name:'歷史加入',requestId:randomUUID()})
    expect(activityCode).toMatch(/^\d{6}$/)
    const join = (groupName: string, code = activityCode) =>
      post('student', '/student/activities/join', { activityCode: code, groupName })
    const same = await Promise.all([join('甲組'), join(' 甲組 ')])
    expect(same.map((response) => response.statusCode)).toEqual([201, 201])
    expect(same[0].json().groupId).toBe(same[1].json().groupId)
    expect((await join('乙組')).json().groupId).not.toBe(same[0].json().groupId)
    expect((await join(' ')).statusCode).toBe(400)
    expect((await join('甲組', 'abcdef')).statusCode).toBe(400)
    await db.execute([{ sql: "UPDATE activity SET phase = 'answer' WHERE id = ?", params: [activityId] }])
    expect((await join('甲組')).statusCode).toBe(409)
  } finally {
    await entries.close()
    await db.close()
  }
})
