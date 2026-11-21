import { expect, test } from 'vitest'
import { GroupAuthLimits } from '../../apps/server/src/admission/auth-limits'
import { operationIntentSigner, teachingLimits } from '../../apps/server/src/config/teaching'

test('intent HMAC is stable across restarts and rejects short or absent environment keys', () => {
  const env = { OPERATION_INTENT_KEY: 'fixture-key-for-unit-tests-only-32bytes' }
  expect(operationIntentSigner(env)('one')).toBe(operationIntentSigner(env)('one'))
  expect(operationIntentSigner(env)('one')).not.toBe(operationIntentSigner(env)('two'))
  for (const key of [undefined, '', 'short', ' '.repeat(32)]) expect(() => operationIntentSigner({ OPERATION_INTENT_KEY: key })).toThrow('OPERATION_INTENT_KEY')
  expect(teachingLimits.oidcIntents).toBe(200)
  expect(teachingLimits.outboxWaitingActivities).toBe(32)
})

test('failed guesses have bounded separate sources, exact ten-failure boundary and expiry', () => {
  let now = 0
  const limits = new GroupAuthLimits(() => now)
  for (let i = 0; i < 10; i++) {
    expect(limits.canAttempt('ip', 'activity', 'group')).toBe(true)
    limits.failed('ip', 'activity', 'group')
  }
  expect(limits.canAttempt('ip', 'activity', 'group')).toBe(false)
  expect(limits.canAttempt('ip', 'activity', 'other')).toBe(true)
  now = 60_000
  expect(limits.canAttempt('ip', 'activity', 'group')).toBe(true)
  for (let i = 0; i < 2000; i++) limits.failed(String(i), 'activity', 'group')
  expect(limits.canAttempt('new', 'activity', 'group')).toBe(false)
})

test('password pool admits two running and eight waiting, rejects excess and drains after release', async () => {
  const pool = new GroupAuthLimits()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const jobs = Array.from({ length: 10 }, () => pool.compute(() => gate))
  await expect(pool.compute(async () => undefined)).rejects.toThrow('嘗試次數過多')
  release(); await Promise.all(jobs)
  await expect(pool.compute(async () => 1)).resolves.toBe(1)
})
