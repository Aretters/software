import { useState, useRef, type FormEvent } from 'react'
import { errorMessage, put } from '../api/request'

/** E-11：準備階段設定整場倒數（不計時，或 1–3600 秒）。開始活動後由伺服器固定期限。 */
export function TimerSetting({ id, durationSeconds, revision = 0, perQuestion = false }: { id: string; durationSeconds: number | null; revision?: number; perQuestion?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')

  const pending = useRef<{ key: string; requestId: string } | undefined>(undefined)

  async function save(value: number | null) {
    if (busy) return
    const key=JSON.stringify([id,value,revision]);
    if(pending.current?.key!==key)pending.current={key,requestId:crypto.randomUUID()};
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await put<{ durationSeconds: number | null }>(`/teacher/activities/${encodeURIComponent(id)}/timer`, { durationSeconds: value, expectedRevision: revision, requestId: pending.current!.requestId })
      setNotice(result.durationSeconds === null ? '已設定為不計時' : `已設定整場倒數 ${result.durationSeconds} 秒`)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const raw = String(new FormData(event.currentTarget).get('durationSeconds') ?? '').trim()
    if (!raw) { void save(null); return }
    const value = Number(raw)
    if (!/^\d+$/.test(raw) || !Number.isInteger(value) || value < 1 || value > 3600) {
      setError('倒數請留空表示不計時，或輸入 1 至 3600 的整數秒')
      return
    }
    void save(value)
  }

  return <form className="timer-setting" onSubmit={submit} noValidate aria-label="整場倒數">
    <label>整場倒數（秒）
      <input name="durationSeconds" type="number" min={1} max={3600} step={1} defaultValue={durationSeconds ?? ''} placeholder="留空＝不計時"/>
      <small>目前：{durationSeconds === null ? '不計時' : `${durationSeconds} 秒`}。{perQuestion ? '逐題模式每開一題重新計時，到期自動關題、最後一題到期自動結束；全題模式從按「開始活動」起算整場時間。' : '從按「開始活動」起算，時間到自動結束。'}</small>
    </label>
    <button className="secondary" disabled={busy}>{busy ? '設定中…' : '設定倒數'}</button>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </form>
}
