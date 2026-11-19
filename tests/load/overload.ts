import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import type { Environment } from './run.ts'

export async function overload({ createRound, request, submissions }: Environment) {
  const summary = []
  for (const scenario of ['recovery', 'end'] as const) {
    const round = await createRound(80, 10, 9)
    assert.equal((await request(round, -1, 'start', {})).status, 200)
    const results: Promise<{ status: number; ms: number }>[] = []
    const count = 9600
    const started = performance.now()
    let endCount: number | undefined
    for (let tick = 0; tick < count; tick += 8) {
      const due = started + tick * (1000 / 160)
      if (due > performance.now()) await delay(due - performance.now())
      if (scenario === 'end' && tick === count - 800) {
        assert.equal((await request(round, -1, 'end', {})).status, 200)
        endCount = (await submissions(round)).length
      }
      for (let offset = 0; offset < 8; offset++) {
        const i = tick + offset
        results.push(request(round, i % 80, 'submissions', {
          questionNo: String((Math.floor(i / 80) % 8) + 1),
          answerText: i % 23 === 0 ? '過'.repeat(1800) : '測試',
        }).catch(() => ({ status: 0, ms: 10000 })))
      }
    }
    const drained = performance.now()
    const responses = await Promise.all(results)
    const statuses: Record<string, number> = {}
    for (const { status } of responses) statuses[status] = (statuses[status] ?? 0) + 1
    assert.ok((statuses[429] ?? 0) + (statuses[503] ?? 0) > 0)
    assert.ok(statuses[413] > 0)
    assert.equal(statuses[0] ?? 0, 0)
    const rows = await submissions(round)
    assert.equal(rows.length, statuses[201])
    assert.deepEqual(rows.map((row) => row.receipt_seq), rows.map((_, i) => i + 1))
    let recoveredMs: number | undefined
    const afterPeak = async (answerText: string) => {
      let status = 0
      do {
        status = (await request(round, 79, 'submissions', { questionNo: '9', answerText })).status
        if (status !== 429 && status !== 503) return status
        await delay(75)
      } while (performance.now() - drained < 5000)
      return status
    }
    if (scenario === 'recovery') {
      assert.equal(await afterPeak('恢復'), 201)
      recoveredMs = Math.ceil(performance.now() - drained)
      assert.ok(recoveredMs <= 5000)
    } else {
      assert.equal(rows.length, endCount)
      assert.equal(await afterPeak('太晚'), 409)
    }
    const ms = responses.map((response) => response.ms).sort((a, b) => a - b)
    summary.push({ scenario, statuses, ratePerSecond: Math.round(count / ((drained - started) / 1000)), p95Ms: Math.ceil(ms[Math.ceil(ms.length * 0.95) - 1]), recoveredMs })
  }
  return summary
}
