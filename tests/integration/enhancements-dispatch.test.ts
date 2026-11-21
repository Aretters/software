import { expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import { testApp } from '../fixtures/teacher-onboarding/app'

test('006 creation is explicit and idempotent; old activities stay outside new policy', async () => {
  const f = testApp()
  try {
    const owner = await f.account()
    const body = { name: '新教室', requestId: randomUUID(), profile: 'extended', rulesVersion: 'classroom-v1' }
    const first = await f.req('/teacher/activities', body, owner.cookie)
    expect(first.statusCode).toBe(201)
    expect(first.json().rulesVersion).toBe('classroom-v1')
    const id = first.json().activityId
    const replay = await f.req('/teacher/activities', body, owner.cookie)
    expect(replay.statusCode).toBe(200)
    expect(replay.json().activityId).toBe(id)
    expect((await f.req('/teacher/activities', { ...body, name: '不同意圖' }, owner.cookie)).statusCode).toBe(409)
    const old = await f.req('/teacher/activities', { name: '舊規則', requestId: randomUUID() }, owner.cookie)
    const [rules] = await f.db.execute([{ sql: 'SELECT activity_id FROM activity_rules', mode: 'all' }])
    expect(rules).toEqual([{ activity_id: id }])
    expect(old.json().rulesVersion).toBeUndefined()
    // A partially implemented classroom cannot silently fall back to passwordless legacy joining.
    expect((await f.req('/student/activities/join', { activityCode: first.json().activityCode, groupName: 'A' }, undefined, 'student')).statusCode).not.toBe(201)
  } finally { await f.close() }
})

test('006 creation rejects unknown versions, base profile, extra fields and unauthenticated callers', async () => {
  const f = testApp()
  try {
    const owner = await f.account()
    const body = { name: '新教室', requestId: randomUUID(), rulesVersion: 'classroom-v1' }
    for (const bad of [{ ...body, rulesVersion: 'other' }, { ...body, profile: 'base' }, { ...body, unknown: true }]) {
      expect((await f.req('/teacher/activities', bad, owner.cookie)).statusCode).toBe(400)
    }
    expect((await f.req('/teacher/activities', body)).statusCode).toBe(401)
  } finally { await f.close() }
})
