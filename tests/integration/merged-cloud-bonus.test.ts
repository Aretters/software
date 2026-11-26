import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { testApp } from '../fixtures/teacher-onboarding/app'
import { createCloudEntry } from '../../apps/server/src/http/bootstrap'
import { registerPrepareRoutes } from '../../apps/server/src/http/prepare-routes'
import { registerDeadlineRoutes } from '../../apps/server/src/http/deadline-routes'
import { registerViewRoutes } from '../../apps/server/src/http/view-routes'
import { ReceiveQueue } from '../../apps/server/src/admission/fifo'

test('cloud shared entry preserves profile and timer intent; versioned settings reject stale and foreign writes', async () => {
  const fixture = testApp(), queue = new ReceiveQueue()
  const origin = new URL('https://classroom.example')
  const cloud = createCloudEntry({ origin, port: 8080 }, apps => {
    registerPrepareRoutes(apps, fixture.db, { username: '', passwordHash: '' })
    registerDeadlineRoutes(apps.teacher, fixture.db, queue)
    registerViewRoutes(apps, fixture.db)
  })
  try {
    const owner = await fixture.account(), other = await fixture.account()
    const request = (url: string, payload: object, cookie = owner.cookie, method: 'POST' | 'PUT' = 'POST') =>
      cloud.teacher.inject({ method, url, headers: { host: origin.host, origin: origin.origin, cookie }, payload })
    const intent = { name: '雲端整合', profile: 'extended', durationSeconds: 30, requestId: randomUUID() }
    const created = await request('/teacher/activities', intent)
    expect(created.statusCode).toBe(201)
    expect(created.json().profile).toBe('extended')
    const id = created.json().activityId
    const timer = { durationSeconds: 60, expectedRevision: 0, requestId: randomUUID() }
    expect((await request(`/teacher/activities/${id}/timer`, timer, owner.cookie, 'PUT')).statusCode).toBe(200)
    // Identical retries succeed even after the activity revision changed.
    expect((await request(`/teacher/activities/${id}/timer`, timer, owner.cookie, 'PUT')).statusCode).toBe(200)
    expect((await request(`/teacher/activities/${id}/timer`, { ...timer, requestId: randomUUID() }, owner.cookie, 'PUT')).json().code).toBe('VERSION_CONFLICT')
    expect((await request(`/teacher/activities/${id}/timer`, { ...timer, durationSeconds: 10 }, owner.cookie, 'PUT')).json().code).toBe('REQUEST_CONFLICT')
    expect((await request(`/teacher/activities/${id}/timer`, timer, other.cookie, 'PUT')).statusCode).toBe(404)
    expect((await request('/teacher/activities', intent)).statusCode).toBe(200)
    expect((await request('/teacher/activities', { ...intent, durationSeconds: 31 })).statusCode).toBe(409)
    expect((await request('/teacher/activities', { ...intent, profile: 'base' })).statusCode).toBe(409)
    const view = await cloud.teacher.inject({ method: 'GET', url: `/teacher/activities/${id}/view`, headers: { host: origin.host, cookie: owner.cookie } })
    expect(view.json()).toMatchObject({ profile: 'extended', durationSeconds: 60, activityRevision: 1 })
    const base = await request('/teacher/activities', { name: '舊模式', profile: 'base', requestId: randomUUID() })
    expect(base.statusCode).toBe(400);expect(base.json().code).toBe('NEW_ACTIVITY_RULES_REQUIRED')
  } finally {
    await cloud.close()
    await fixture.close()
  }
})
