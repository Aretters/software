import {seedHistoricalActivity} from '../fixtures/activity-history'
import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { bonusBaseline } from '../fixtures/bonus/scenarios'
import { testApp } from '../fixtures/teacher-onboarding/app'
import { applyMigrations } from '../../apps/server/src/db/migrations'
import { bonusOperation } from '../../apps/server/src/activity/units'
import { serverNow } from '../../apps/server/src/activity/clock'
import { DeadlineScheduler } from '../../apps/server/src/activity/deadline-scheduler'
import { ReceiveQueue } from '../../apps/server/src/admission/fifo'
import { registerDeadlineRoutes } from '../../apps/server/src/http/deadline-routes'
import { registerLiveRoutes } from '../../apps/server/src/http/live-routes'
import { registerEndRoute } from '../../apps/server/src/http/end-route'
import { registerViewRoutes } from '../../apps/server/src/http/view-routes'

// E-11 / T040–T043：整場倒數設定、截止邊界、自動與手動結束只結算一次、排程器。

function httpApp() {
  const a = testApp(), queue = new ReceiveQueue()
  registerDeadlineRoutes(a.entries.teacher, a.db, queue)
  registerLiveRoutes(a.entries, a.db, queue)
  registerEndRoute(a.entries.teacher, a.db, queue)
  registerViewRoutes(a.entries, a.db)
  const timer = async (id: string, payload: unknown, cookie: string) => {
    const [row] = await a.db.execute<[{revision:number}|undefined]>([{sql:'SELECT revision FROM activity WHERE id=?',params:[id],mode:'get'}]);
    return a.entries.teacher.inject({
    method: 'PUT', url: `/teacher/activities/${id}/timer`, payload: {requestId:randomUUID(),expectedRevision:row?.revision??0,...payload as object},
    headers: { host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173', cookie },
  })}
  return { ...a, queue, timer }
}

async function extendedActivity(a: ReturnType<typeof httpApp>, cookie: string, name = '倒數活動', profile?: 'base') {
  const activity = await seedHistoricalActivity(a.db,cookie,{name,requestId:randomUUID(),...(profile?{profile}:{})})
  await a.db.execute([{ sql: "INSERT INTO question VALUES (?,'1','1',NULL,0,0,1,NULL)", params: [activity.activityId] }])
  return activity as { activityId: string; activityCode: string }
}

test('timer accepts null or integer 1–3600 only, in the prepare phase of extended activities owned by the teacher', async () => {
  const a = httpApp()
  try {
    const owner = await a.account(), other = await a.account()
    const { activityId: id } = await extendedActivity(a, owner.cookie)
    for (const ok of [null, 1, 3600]) {
      const response = await a.timer(id, { durationSeconds: ok }, owner.cookie)
      expect([response.statusCode, response.json().durationSeconds]).toEqual([200, ok])
    }
    for (const bad of [0, 3601, 1.5, '60', -1]) {
      const response = await a.timer(id, { durationSeconds: bad }, owner.cookie)
      expect([response.statusCode, response.json().code]).toEqual([400, 'INVALID_TIMER'])
    }
    expect((await a.timer(id, {}, owner.cookie)).statusCode).toBe(400)
    expect((await a.timer(id, { durationSeconds: 60, extra: 1 }, owner.cookie)).statusCode).toBe(400)
    expect((await a.timer(id, { durationSeconds: 60 }, other.cookie)).statusCode).toBe(404)
    const teacherView = (await a.req(`/teacher/activities/${id}/view`, undefined, owner.cookie)).json()
    expect(teacherView.durationSeconds).toBe(3600)

    const base = await extendedActivity(a, owner.cookie, '舊規則', 'base')
    expect((await a.timer(base.activityId, { durationSeconds: 60 }, owner.cookie)).json().code).toBe('LEGACY_MODE')

    expect((await a.timer(id, { durationSeconds: 60 }, owner.cookie)).statusCode).toBe(200)
    const [codeRow] = await a.db.execute([{ sql: 'SELECT activity_code AS code FROM activity WHERE id=?', params: [id], mode: 'get' }])
    const joined = await a.req('/student/activities/join', { activityCode: (codeRow as { code: string }).code, groupName: '甲' }, undefined, 'student')
    const student = joined.cookies.map(c => `${c.name}=${c.value}`).join('; ')
    const before = serverNow()
    expect((await a.req(`/teacher/activities/${id}/start`, {}, owner.cookie)).statusCode).toBe(200)
    const after = serverNow()
    const [row] = await a.db.execute([{ sql: 'SELECT deadline_at AS deadlineAt FROM activity WHERE id=?', params: [id], mode: 'get' }])
    const deadlineAt = (row as { deadlineAt: number }).deadlineAt
    expect(deadlineAt).toBeGreaterThanOrEqual(before + 60_000)
    expect(deadlineAt).toBeLessThanOrEqual(after + 60_000)
    // 開始後期限固定，不能再改。
    expect((await a.timer(id, { durationSeconds: 3600 }, owner.cookie)).json().code).toBe('WRONG_PHASE')
    // 學生重整後取得同一個伺服器期限，且看不到老師的倒數設定。
    const studentView = (await a.req(`/student/activities/${id}/view`, undefined, student, 'student')).json()
    expect(studentView.deadlineAt).toBe(deadlineAt)
    expect(studentView.durationSeconds).toBeUndefined()
  } finally {
    await a.close()
  }
})

function engineSetup(duration: number | null) {
  const db = bonusBaseline()
  applyMigrations(db)
  db.prepare("INSERT INTO activity(id,activity_code,mode,bonus_profile,owner_teacher_id,duration_seconds) VALUES ('d','222333','scoring-priority','extended','t',?)").run(duration)
  db.exec("INSERT INTO activity_group VALUES ('d','g1','甲','甲'),('d','g2','乙','乙'); INSERT INTO question VALUES ('d','1','1',NULL,0,0,1,NULL),('d','2','2',NULL,0,1,1,NULL);")
  bonusOperation(db, 'start', { id: 'd', time: 1000 })
  bonusOperation(db, 'unit-open', { id: 'd', unitId: '1', expectedRevision: 0, requestId: randomUUID(), time: 1001 })
  const submit = (group: string, time: number) => bonusOperation(db, 'batch-submit', { id: 'd', group, unitId: '1', requestId: randomUUID(), answers: [{ questionNo: '1', answerText: group, wager: 1 }], time })
  const phase = () => (db.prepare("SELECT phase,closed_at AS closedAt FROM activity WHERE id='d'").get() as { phase: string; closedAt: number | null })
  return { db, submit, phase }
}

test('deadline is fixed at start; arrival 1 ms before is accepted, exactly at and after are rejected', () => {
  const { db, submit } = engineSetup(10)
  try {
    expect((db.prepare("SELECT deadline_at AS d FROM activity WHERE id='d'").get() as { d: number }).d).toBe(11000)
    expect(submit('g1', 10999)).toMatchObject({ accepted: true })
    expect(() => submit('g2', 11000)).toThrow('DOMAIN:DEADLINE_REACHED')
    expect(() => submit('g2', 11001)).toThrow('DOMAIN:DEADLINE_REACHED')
    expect(() => bonusOperation(db, 'unit-close', { id: 'd', unitId: '1', expectedRevision: 1, requestId: randomUUID(), time: 11000 })).toThrow('DOMAIN:DEADLINE_REACHED')
  } finally { db.close() }
})

test('expire before the deadline does nothing; at the deadline it closes the open unit and ends once, racing manual end', () => {
  const { db, submit, phase } = engineSetup(10)
  try {
    submit('g1', 5000)
    expect(bonusOperation(db, 'expire', { id: 'd', time: 10999 })).toBe(false)
    expect(phase().phase).toBe('answer')
    expect(bonusOperation(db, 'expire', { id: 'd', time: 11000 })).toBe(true)
    expect(phase()).toEqual({ phase: 'results', closedAt: 11000 })
    expect((db.prepare("SELECT status FROM question_unit WHERE activity_id='d' AND id='1'").get() as { status: string }).status).toBe('closed')
    const streaks = () => db.prepare("SELECT group_id AS g,miss_streak AS s FROM priority_state WHERE activity_id='d' ORDER BY group_id").all()
    const settled = streaks()
    expect(settled).toEqual([{ g: 'g1', s: 0 }, { g: 'g2', s: 1 }])
    // 第二次到期與晚到的手動結束都不再結算。
    expect(bonusOperation(db, 'expire', { id: 'd', time: 12000 })).toBe(false)
    expect(bonusOperation(db, 'end', { id: 'd', time: 12001 })).toBe(false)
    expect(streaks()).toEqual(settled)
    expect(phase().closedAt).toBe(11000)
  } finally { db.close() }
})

test('without a timer, expire never ends the activity', () => {
  const { db, phase } = engineSetup(null)
  try {
    expect((db.prepare("SELECT deadline_at AS d FROM activity WHERE id='d'").get() as { d: number | null }).d).toBeNull()
    expect(bonusOperation(db, 'expire', { id: 'd', time: Number.MAX_SAFE_INTEGER })).toBe(false)
    expect(phase().phase).toBe('answer')
  } finally { db.close() }
})

test('scheduler ends due activities through the FIFO, deduplicates concurrent sweeps and retries when the queue is full', async () => {
  const a = httpApp()
  try {
    const owner = await a.account()
    const { activityId: id } = await extendedActivity(a, owner.cookie)
    expect((await a.timer(id, { durationSeconds: 5 }, owner.cookie)).statusCode).toBe(200)
    expect((await a.req(`/teacher/activities/${id}/start`, {}, owner.cookie)).statusCode).toBe(200)
    const [row] = await a.db.execute([{ sql: 'SELECT deadline_at AS d FROM activity WHERE id=?', params: [id], mode: 'get' }])
    const deadline = (row as { d: number }).d
    const phase = async () => ((await a.db.execute([{ sql: 'SELECT phase FROM activity WHERE id=?', params: [id], mode: 'get' }]))[0] as { phase: string }).phase
    let now = deadline - 1

    // 佇列滿（老師槽位 0）時不結束，之後有空位再重試。
    const blocked = new DeadlineScheduler(a.db, new ReceiveQueue(64, 0), () => deadline + 10)
    await blocked.sweep()
    expect(await phase()).toBe('answer')

    const scheduler = new DeadlineScheduler(a.db, a.queue, () => now)
    await scheduler.sweep()
    expect(await phase()).toBe('answer')
    now = deadline
    await Promise.all([scheduler.sweep(), scheduler.sweep()])
    expect(await phase()).toBe('results')
    const [ended] = await a.db.execute([{ sql: 'SELECT closed_at AS c, revision FROM activity WHERE id=?', params: [id], mode: 'get' }])
    await scheduler.sweep()
    const [again] = await a.db.execute([{ sql: 'SELECT closed_at AS c, revision FROM activity WHERE id=?', params: [id], mode: 'get' }])
    expect(again).toEqual(ended)
    await scheduler.stop()
  } finally {
    await a.close()
  }
})
