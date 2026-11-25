import type { ReceiveQueue } from '../admission/fifo.ts'
import type { ClassroomDatabase } from '../db/writer.ts'
import { serverNow, type Clock } from './clock.ts'

/**
 * E-11：單一排程器定期掃描到期活動，把 expire 排進與開始／送答／結束相同的 FIFO，
 * 因此不會越過已入列、截止前送達的答案。同一活動同時只排一次；佇列滿時下一輪再試。
 * 自動結束與手動結束共用 units.ts 的同一結束交易，只會結算一次。
 */
export class DeadlineScheduler {
  private readonly db: ClassroomDatabase
  private readonly queue: ReceiveQueue
  private readonly clock: Clock
  private readonly intervalMs: number
  private readonly inFlight = new Set<string>()
  private timer?: ReturnType<typeof setInterval>
  private sweeping?: Promise<void>

  constructor(db: ClassroomDatabase, queue: ReceiveQueue, clock: Clock = serverNow, intervalMs = 250) {
    this.db = db
    this.queue = queue
    this.clock = clock
    this.intervalMs = intervalMs
  }

  /** 掃描一次並等待本輪排入的到期操作完成；服務對外前呼叫一次，讓重啟前已到期的活動先收斂為結果。 */
  sweep(): Promise<void> {
    this.sweeping ??= this.run().finally(() => { this.sweeping = undefined })
    return this.sweeping
  }

  private async run() {
    const now = this.clock()
    const [due] = await this.db.execute<[{ id: string }[]]>([{
      sql: "SELECT id FROM activity WHERE phase='answer' AND bonus_profile='extended' AND deadline_at IS NOT NULL AND deadline_at<=?",
      params: [now], mode: 'all',
    }])
    // 007: per-unit countdown of edition-2 sequential activities, through the same FIFO.
    const [dueUnits] = await this.db.execute<[{ id: string; unitId: string }[]]>([{
      sql: "SELECT u.activity_id AS id,u.id AS unitId FROM question_unit u JOIN activity a ON a.id=u.activity_id WHERE a.phase='answer' AND u.status='open' AND u.deadline_at IS NOT NULL AND u.deadline_at<=?",
      params: [now], mode: 'all',
    }])
    const work: Promise<unknown>[] = []
    for (const { id, unitId } of dueUnits) {
      const key = `${id}:unit:${unitId}`
      if (this.inFlight.has(key)) continue
      const pending = this.queue.enqueue('teacher', () => this.db.operation('expire-unit', { id, unitId, time: this.clock() }))
      if (!pending) break
      this.inFlight.add(key)
      work.push(pending.catch(() => undefined).finally(() => { this.inFlight.delete(key) }))
    }
    for (const { id } of due) {
      if (this.inFlight.has(id)) continue
      const pending = this.queue.enqueue('teacher', () => this.db.operation('expire', { id, time: this.clock() }))
      if (!pending) break
      this.inFlight.add(id)
      work.push(pending.catch(() => undefined).finally(() => { this.inFlight.delete(id) }))
    }
    await Promise.all(work)
  }

  start() {
    this.timer ??= setInterval(() => { void this.sweep().catch(() => undefined) }, this.intervalMs)
  }

  async stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
    await this.sweeping?.catch(() => undefined)
  }
}
