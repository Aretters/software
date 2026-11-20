import { useEffect, useState } from 'react'

export type TimeSync = { epoch: number; monotonic: number }

/** 以伺服器回傳的 X-Server-Time 校時後的現在時刻；沒有校時資料時退回本機時間。 */
export function serverClock(timeSync?: TimeSync) {
  return timeSync ? timeSync.epoch + performance.now() - timeSync.monotonic : Date.now()
}

export function formatRemaining(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * E-11 整場倒數顯示。期限由伺服器在開始時固定，前端只負責顯示；
 * 時間到後不自行宣告結束，而是等待伺服器自動結束並由輪詢切換到結果畫面。
 */
export function Countdown({ deadlineAt, timeSync }: { deadlineAt?: number | null; timeSync?: TimeSync }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!deadlineAt) return
    const timer = setInterval(() => setTick(n => n + 1), 250)
    return () => clearInterval(timer)
  }, [deadlineAt])
  if (!deadlineAt) return null
  const remaining = deadlineAt - serverClock(timeSync)
  return <p className="countdown" role="timer" aria-live="off">
    {remaining > 0 ? <>剩餘時間 <strong>{formatRemaining(remaining)}</strong></> : '時間到，系統正在結束活動…'}
  </p>
}
