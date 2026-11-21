import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import type { Environment } from './run.ts'

export async function classroom({ createRound, request,scoring,extended,verifyScores }: Environment) {
  const summary = []
  for (let iteration = 0; iteration < 3; iteration++) {
    const round = await createRound(40, 10, 1)
    const prepared = await request(round, 0, 'view')
    assert.equal(prepared.body.phase, 'prepare')
    const openAt = performance.now()
    assert.equal((await request(round, -1, 'start', {})).status, 200)
    if(scoring)assert.equal((await request(round,-1,'rounds/open',{questionNo:'1',expectedRevision:0,requestId:randomUUID()})).status,200)
    const ready = await Promise.all(Array.from({ length: 40 }, (_, i) => request(round, i, 'view')))
    assert.ok(ready.every((result) => result.body.phase === 'answer'))
    assert.ok(performance.now() - openAt <= 2000)
    const sent = performance.now()
    const tasks = Array.from({ length: 40 }, (_, i) => request(round, i, 'submissions', { questionNo: '1', answerText: '測試' }))
    const sendWindowMs = Math.ceil(performance.now() - sent)
    const results = await Promise.all(tasks)
    const statuses = results.map((result) => result.status)
    const p95Ms = Math.ceil(results.map((result) => result.ms).sort((a, b) => a - b)[37])
    assert.equal(statuses.filter((status) => status === 201).length, 10)
    assert.equal(statuses.filter((status) => status === 409).length, 30)
    assert.ok(sendWindowMs <= 1000 && p95Ms <= 2000)
    const progress = await request(round, -1, 'view')
    assert.equal(progress.body.groups.reduce((total: number, group: { submissions: unknown[] }) => total + group.submissions.length, 0), 10*(extended?2:1))
    assert.ok(performance.now() - sent <= 2000)
    if(scoring){
      assert.equal((await request(round,-1,'rounds/close',{questionNo:'1',expectedRevision:1,requestId:randomUUID()})).status,200)
      for(const group of progress.body.groups){
        const input={groupId:group.id,questionNo:'1',status:'correct',expectedRevision:0,requestId:randomUUID()}
        assert.equal((await request(round,-1,'judgments',input)).status,200)
        assert.equal((await request(round,-1,'judgments',input)).status,200)
      }
      await verifyScores(round)
    }
    const endAt = performance.now()
    assert.equal((await request(round, -1, 'end', {})).status, 200)
    const views = await Promise.all(ready.map((_, i) => request(round, i, 'view')))
    assert.ok(views.every((result) => result.body.phase === 'results'))
    assert.ok(performance.now() - endAt <= 2000)
    summary.push({ lesson: iteration + 1, accepted: 10, duplicate: 30, sendWindowMs, p95Ms })
  }
  return summary
}
