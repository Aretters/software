export class ReceiveQueue {
  private tail: Promise<void> = Promise.resolve()
  private readonly pending = { teacher: 0, student: 0 }

  private readonly studentCapacity: number
  private readonly teacherCapacity: number

  constructor(studentCapacity = 64, teacherCapacity = 4) {
    this.studentCapacity = studentCapacity
    this.teacherCapacity = teacherCapacity
  }

  enqueue<T>(role: 'teacher' | 'student', operation: () => Promise<T>): Promise<T> | undefined {
    const limit = role === 'teacher' ? this.teacherCapacity : this.studentCapacity
    if (this.pending[role] >= limit) return undefined
    this.pending[role]++
    const result = this.tail.then(operation).finally(() => { this.pending[role]-- })
    this.tail = result.then(() => {}, () => {})
    return result
  }
}
