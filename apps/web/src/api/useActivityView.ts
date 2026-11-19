import { useEffect, useState } from 'react'

export type Submission = { questionNo: string; answerText: string; receivedAt?: number }
export type Result = { questionNo: string; groupName: string | null; answerText: string | null }
export type View = {
  phase: 'prepare' | 'answer' | 'results'
  questions: string[]
  groups?: { id: string; name: string; submissions: Submission[] }[]
  submissions?: Submission[]
  results?: Result[]
}

export function useActivityView(role: 'teacher' | 'student', id?: string) {
  const [view, setView] = useState<View>()
  const [error, setError] = useState('')
  useEffect(() => {
    setView(undefined)
    setError('')
    if (!id) return
    const controller = new AbortController()
    let etag: string | null = null
    let interval: ReturnType<typeof setTimeout> | undefined
    let delay = 500
    async function update() {
      try {
        const response = await fetch(`/${role}/activities/${id}/view`, {
          headers: etag ? { 'If-None-Match': etag } : {},
          cache: 'no-cache', signal: controller.signal,
        })
        if (controller.signal.aborted) return
        if (response.status !== 304) {
          if (!response.ok) {
            const problem = await response.json().catch(() => ({}))
            if (response.status === 401 || response.status === 403 || response.status === 404) {
              if (!controller.signal.aborted) { setView(undefined); setError(problem.message ?? '請重新加入活動') }
              return
            }
            throw new Error()
          }
          const next = await response.json() as View
          if (controller.signal.aborted) return
          etag = response.headers.get('etag')
          setView(next)
        }
        setError('')
        delay = 500
      } catch {
        if (controller.signal.aborted) return
        setError('暫時無法更新活動，正在重試')
        delay = Math.min(delay * 2, 2000)
      }
      interval = setTimeout(() => { void update() }, delay + Math.floor(Math.random() * 101) - 50)
    }
    void update()
    return () => { controller.abort(); clearTimeout(interval) }
  }, [role, id])
  return { view, error }
}
