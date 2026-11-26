import {seedHistoricalActivity} from '../fixtures/activity-history'
import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { testApp } from '../fixtures/teacher-onboarding/app'
import { ReceiveQueue } from '../../apps/server/src/admission/fifo'
import { registerUnitRoutes } from '../../apps/server/src/http/unit-routes'
import { registerLiveRoutes } from '../../apps/server/src/http/live-routes'
import { registerScoringRoutes } from '../../apps/server/src/http/scoring-routes'
import { registerEndRoute } from '../../apps/server/src/http/end-route'
import { registerViewRoutes } from '../../apps/server/src/http/view-routes'
import { registerBonusRoutes } from '../../apps/server/src/http/bonus-routes'

// T046：新活動預設採 extended；明確指定 base 才沿用 002 逐題規則。
test('new activities use edition2; base new creates and unknown profiles are rejected', async () => {
  const a = testApp()
  try {
    const owner = await a.account()
    const created = await a.req('/teacher/activities', { name: '預設模式', requestId: randomUUID() }, owner.cookie)
    expect(created.statusCode).toBe(201)
    expect(created.json().profile).toBe('extended')
    const base = await a.req('/teacher/activities', { name: '基本模式', requestId: randomUUID(), profile: 'base' }, owner.cookie)
    expect([base.statusCode,base.json().code]).toEqual([400,'NEW_ACTIVITY_RULES_REQUIRED'])
    const invalid = await a.req('/teacher/activities', { name: '錯誤模式', requestId: randomUUID(), profile: 'vip' }, owner.cookie)
    expect([invalid.statusCode, invalid.json().code]).toEqual([400, 'INVALID_ACTIVITY'])
    const [rows] = await a.db.execute([{ sql: 'SELECT name,bonus_profile AS profile FROM activity ORDER BY name', mode: 'all' }])
    expect(rows).toEqual([{ name: '預設模式', profile: 'extended' }])
  } finally {
    await a.close()
  }
})

test('a seeded historical extended activity runs units, batches, fallback winner and ranking without manual setup', async () => {
  const a = testApp(), q = new ReceiveQueue()
  registerUnitRoutes(a.entries, a.db, q)
  registerLiveRoutes(a.entries, a.db, q)
  registerScoringRoutes(a.entries.teacher, a.db, q)
  registerEndRoute(a.entries.teacher, a.db, q)
  registerViewRoutes(a.entries, a.db)
  registerBonusRoutes(a.entries, a.db)
  try {
    const owner = await a.account()
    const activity = await seedHistoricalActivity(a.db,owner.cookie,{ name: '完整加分', requestId: randomUUID() }), id = activity.activityId
    await a.db.execute([{ sql: "INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL)", params: [id] }])
    const join = async (groupName: string) => {
      const joined = await a.req('/student/activities/join', { activityCode: activity.activityCode, groupName }, undefined, 'student')
      return joined.cookies.map(c => `${c.name}=${c.value}`).join('; ')
    }
    const first = await join('甲'), second = await join('乙')
    expect((await a.req(`/teacher/activities/${id}/start`, {}, owner.cookie)).statusCode).toBe(200)
    const teacherView = (await a.req(`/teacher/activities/${id}/view`, undefined, owner.cookie)).json()
    expect(teacherView.profile).toBe('extended')
    expect(teacherView.units.map((u: { id: string }) => u.id)).toEqual(['1'])
    expect((await a.req(`/teacher/activities/${id}/units/open`, { unitId: '1', requestId: randomUUID(), expectedRevision: 0 }, owner.cookie)).statusCode).toBe(200)
    const submit = (cookie: string, answerText: string) => a.req(`/student/activities/${id}/batches`, { unitId: '1', requestId: randomUUID(), answers: [{ questionNo: '1', answerText, wager: 2 }] }, cookie, 'student')
    expect((await submit(first, '錯的答案')).statusCode).toBe(200)
    expect((await submit(second, '正確答案')).statusCode).toBe(200)
    expect((await a.req(`/teacher/activities/${id}/units/close`, { unitId: '1', requestId: randomUUID(), expectedRevision: 1 }, owner.cookie)).statusCode).toBe(200)
    const groups = (await a.req(`/teacher/activities/${id}/view`, undefined, owner.cookie)).json().groups as { id: string; name: string }[]
    // 判分走 PUT；testApp 的 req 只送 GET/POST，因此直接 inject。
    const judgeRequest = (name: string, status: string) => a.entries.teacher.inject({
      method: 'PUT', url: `/teacher/activities/${id}/judgments`,
      payload: { groupId: groups.find(g => g.name === name)!.id, questionNo: '1', status, expectedRevision: 0, requestId: randomUUID() },
      headers: { host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173', cookie: owner.cookie },
    })
    expect((await judgeRequest('甲', 'incorrect')).statusCode).toBe(200)
    expect((await judgeRequest('乙', 'correct')).statusCode).toBe(200)
    expect((await a.req(`/teacher/activities/${id}/end`, {}, owner.cookie)).statusCode).toBe(200)
    const studentView = (await a.req(`/student/activities/${id}/view`, undefined, first, 'student')).json()
    // E-05：最早的甲被判錯，正式勝者遞補為判對的乙。
    expect(studentView.results).toEqual([{ questionNo: '1', groupName: '乙', answerText: '正確答案' }])
    const ranking = (await a.req(`/student/activities/${id}/ranking`, undefined, first, 'student')).json()
    expect(ranking.rows.map((r: { name: string; totalScore: number; rank: number }) => [r.name, r.totalScore, r.rank])).toEqual([['乙', 2, 1], ['甲', -2, 2]])
  } finally {
    await a.close()
  }
})
