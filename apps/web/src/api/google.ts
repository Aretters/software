import { useEffect, useState } from 'react'
import { get, post } from './request'

/**
 * 本機模式：伺服器開啟系統瀏覽器並等待授權完成，回傳 true。
 * 雲端模式：伺服器回傳 Google 授權網址，頁面前往授權，回傳 false（之後由 ?google= 顯示結果）。
 */
export async function authorizeGoogle(): Promise<boolean> {
  const returnTo = window.location.pathname + window.location.search.replace(/([?&])google=[^&]*&?/, '$1').replace(/[?&]$/, '')
  const result = await post<{ authorized?: boolean; authorizeUrl?: string }>('/teacher/google/authorize', { returnTo })
  if (result?.authorizeUrl && /^https:\/\/accounts\.google\.com\//.test(result.authorizeUrl)) {
    window.location.assign(result.authorizeUrl)
    return false
  }
  return true
}

/** 讀取 Google 導回後的結果並從網址移除參數。 */
export function takeGoogleResult(): 'ok' | 'error' | undefined {
  const url = new URL(window.location.href)
  const value = url.searchParams.get('google')
  if (value !== 'ok' && value !== 'error') return undefined
  url.searchParams.delete('google')
  history.replaceState(null, '', url)
  return value
}

export type GoogleStatus = { serviceAccount: boolean; email: string | null }

/** Cloud service-account mode (OpenSpec parity): teachers share the sheet instead of authorizing Google. */
export function useGoogleStatus(enabled: boolean) {
  const [status, setStatus] = useState<GoogleStatus>()
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void get<GoogleStatus>('/teacher/google/status').then(value => { if (alive && typeof value?.serviceAccount === 'boolean') setStatus(value) }).catch(() => undefined)
    return () => { alive = false }
  }, [enabled])
  return status
}
