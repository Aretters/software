import { useState, type FormEvent } from 'react'
import { errorMessage, post } from '../api/request'
import type { Submission } from '../api/useActivityView'

export function Answer({ id, questions, submissions, refresh }: {
  id: string
  questions: string[]
  submissions: Submission[]
  refresh: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [accepted, setAccepted] = useState<Submission[]>([])
  const visible = new Map([...accepted, ...submissions].map((item) => [item.questionNo, item]))

  async function submit(event: FormEvent<HTMLFormElement>, questionNo: string) {
    event.preventDefault()
    if (busy || visible.has(questionNo)) return
    const answerText = String(new FormData(event.currentTarget).get('answerText')).trim()
    if (!answerText || Array.from(answerText).length > 512) {
      setError('請輸入 1 至 512 字的答案')
      return
    }
    setBusy(true)
    setError('')
    try {
      await post(`/student/activities/${id}/submissions`, { questionNo, answerText })
      setAccepted((existing) => [...existing, { questionNo, answerText }])
      refresh()
    } catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }

  return <section>
    <h2>作答中</h2>
    {questions.map((questionNo) => visible.has(questionNo)
      ? <p key={questionNo}>第 {questionNo} 題 · 本組已送出：{visible.get(questionNo)?.answerText}</p>
      : <form key={questionNo} onSubmit={(event) => submit(event, questionNo)}>
        <label>第 {questionNo} 題<input name="answerText" maxLength={512} /></label>
        <button disabled={busy}>送出第 {questionNo} 題</button>
      </form>)}
    {error && <p role="alert">{error}</p>}
  </section>
}
