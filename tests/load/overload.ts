import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import type { Environment } from './run.ts'

export async function overload({ createRound, request, submissions,scoring,extended,setDuration,preparePriority,verifyScores }: Environment) {
  const summary = []
  for (const scenario of ['recovery', 'end'] as const) {
    const round = await createRound(80, 10, 9)
    if(extended)await setDuration(round,scenario==='end'?54:3600)
    assert.equal((await request(round, -1, 'start', {})).status, 200)
    const open=async(questionNo:string)=>assert.equal((await request(round,-1,'rounds/open',{questionNo,expectedRevision:0,requestId:randomUUID()})).status,200)
    const close=async(questionNo:string)=>assert.equal((await request(round,-1,'rounds/close',{questionNo,expectedRevision:1,requestId:randomUUID()})).status,200)
    if(scoring){await preparePriority(round);await open('1')}
    const results: Promise<{ status: number; ms: number;body?:Record<string,any> }>[] = []
    const count = 9600
    const started = performance.now()
    let endCount: number | undefined
    for (let tick = 0; tick < count; tick += 8) {
      const due = started + tick * (1000 / 160)
      if (due > performance.now()) await delay(due - performance.now())
      if(scoring&&tick===count/2){
        await close('1')
        const progress=await request(round,-1,'view')
        for(const group of progress.body.groups){
          if(!group.submissions.some((s:{questionNo:string})=>s.questionNo==='1'))continue
          const input={groupId:group.id,questionNo:'1',status:'correct',expectedRevision:0,requestId:randomUUID()}
          assert.equal((await request(round,-1,'judgments',input)).status,200)
          assert.equal((await request(round,-1,'judgments',input)).status,200)
        }
        await open('2')
      }
      if(extended&&tick%160===0){results.push(request(round,-1,'results.csv').catch(()=>({status:0,ms:10000})));results.push(request(round,-1,'clusters?questionNo='+encodeURIComponent('1（1）')+'&match=similar').catch(()=>({status:0,ms:10000})));}
      if (scenario === 'end' && tick === count - 800) {
        if(extended){assert.equal((await request(round,-1,'view')).body.phase,'results');assert.equal((await request(round,-1,'end',{})).status,409)}else assert.equal((await request(round, -1, 'end', {})).status, 200)
        endCount = (await submissions(round)).length
      }
      for (let offset = 0; offset < 8; offset++) {
        const i = tick + offset
        results.push(request(round, i % 80, 'submissions', {
          questionNo: String((Math.floor(i / 80) % 8) + 1),
          answerText: i % 23 === 0 ? '過'.repeat(1800) : '測試',
          ...(scoring&&i%19===0?{wager:4}:{}),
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
    assert.equal(rows.length, (statuses[201]??0)*(extended?2:1))
    assert.deepEqual(rows.map((row) => row.receipt_seq), rows.map((_, i) => i + 1))
    let recoveredMs: number | undefined
    const afterPeak = async (answerText: string) => {
      let status = 0
      do {
        const response=await request(round, 79, 'submissions', { questionNo: '9', answerText })
        status=response.status
        if (status !== 429 && status !== 503 && !(scoring&&response.body.code==='PRIORITY_WAIT')) return status
        await delay(75)
      } while (performance.now() - drained < 5000)
      return status
    }
    if(scoring){assert.ok(responses.some(r=>r.body?.code==='PRIORITY_WAIT'));assert.ok((statuses[400]??0)>0);await verifyScores(round)}
    if (scenario === 'recovery') {
      if(scoring){await close('2');for(let q=3;q<=8;q++){await open(String(q));await close(String(q))}await open('9')}
      assert.equal(await afterPeak('恢復'), 201)
      recoveredMs = Math.ceil(performance.now() - drained)
      assert.ok(recoveredMs <= 5000)
    } else {
      assert.equal(rows.length, endCount)
      assert.equal(await afterPeak('太晚'), 409)
    }
    const ms = responses.map((response) => response.ms).sort((a, b) => a - b)
    summary.push({ scenario, ...(extended?{fixedDeadline:true,autoEnded:scenario==='end',csvAndAnalysisMixed:true}:{}), statuses, ratePerSecond: Math.round(count / ((drained - started) / 1000)), p95Ms: Math.ceil(ms[Math.ceil(ms.length * 0.95) - 1]), recoveredMs })
  }
  return summary
}
