import { useState, type FormEvent } from 'react'
import { useActivityView } from '../api/useActivityView'
import { Results } from './Results'
import { Answer } from './Answer'
import { errorMessage, post } from '../api/request'

type Joined = { activityId: string; groupName: string }

export function Join() {
  const [joined, setJoined] = useState<Joined>()
  const live = useActivityView('student', joined?.activityId)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const values = new FormData(event.currentTarget)
    const activityCode = String(values.get('activityCode')).trim()
    const groupName = String(values.get('groupName')).trim()
    setError('')
    if (!/^\d{6}$/.test(activityCode) || !groupName) {
      setError('請輸入 6 位活動代碼及組名')
      return
    }
    setBusy(true)
    try { setJoined(await post<Joined>('/student/activities/join', { activityCode, groupName })) }
    catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }

  if (joined && live.view?.phase === 'results') return <Results results={live.view.results ?? []} />
  if (joined && live.view?.phase === 'answer') return <Answer id={joined.activityId} questions={live.view.questions} submissions={live.view.submissions ?? []} refresh={() => {}} />
  if (joined) return <section><h2>{joined.groupName}</h2><p role="status">等待老師開始活動</p>{live.error && <p role="alert">{live.error}</p>}</section>
  return <form onSubmit={join} noValidate>
    <h2>加入活動</h2>
    <p className="stage-hint">輸入老師提供的代碼。組名相同的同學會加入同一組。</p>
    <label>活動代碼<input name="activityCode" inputMode="numeric" maxLength={6} autoComplete="off" /></label>
    <label>組名<input name="groupName" maxLength={48} /></label>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy}>{busy ? '正在加入…' : '加入'}</button>
  </form>
}
