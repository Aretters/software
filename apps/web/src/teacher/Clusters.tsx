import { useEffect, useRef, useState } from 'react'
import { errorMessage, get } from '../api/request'
import type { View } from '../api/useActivityView'

type ClusterAnswer = { groupId: string; answerText: string; receiptSeq: number }
export type ClusterResult = {
  analysisVersion: string
  exactGroups: { normalized: string; answers: ClusterAnswer[] }[]
  suggestedGroups: string[][]
  totalCount: number
  approximateComplete: boolean
  reason: 'too_many_answers' | 'answer_too_long' | 'queue_timeout' | 'compute_timeout' | null
  submissionRevision: number
  currentSubmissionRevision: number
  stale: boolean
}

const reasons: Record<string, string> = {
  too_many_answers: '答案超過 200 筆，只顯示完全相同的群集，相近比對未完成。',
  answer_too_long: '有答案超過 128 字，只顯示完全相同的群集，相近比對未完成。',
  queue_timeout: '分析排隊逾時，只顯示完全相同的群集，相近比對未完成。',
  compute_timeout: '相近比對計算逾時，只顯示完全相同的群集。',
}

/**
 * E-06 答案歸類（老師專用）：依題查看完全相同與相近答案，只作參考，不自動判分或更改勝者。
 * 由老師按鈕觸發分析，不自動重試；切題或新請求後，較舊的回應一律丟棄。
 */
export function Clusters({ id, view }: { id: string; view: View }) {
  const [questionNo, setQuestionNo] = useState(view.questions[0] ?? '')
  const [match, setMatch] = useState<'exact' | 'similar'>('similar')
  const [result, setResult] = useState<{ key: string; data: ClusterResult }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const key = `${id}|${questionNo}|${match}`

  // 切換活動、題目或比對方式時丟棄舊結果與進行中的請求。
  useEffect(() => { generation.current++; setResult(undefined); setError(''); setBusy(false) }, [key])
  useEffect(() => { if (!view.questions.includes(questionNo)) setQuestionNo(view.questions[0] ?? '') }, [view.questions, questionNo])

  async function analyze() {
    if (!questionNo) return
    const mine = ++generation.current
    setBusy(true)
    setError('')
    try {
      const query = new URLSearchParams({ questionNo, match }).toString()
      const data = await get<ClusterResult>(`/teacher/activities/${encodeURIComponent(id)}/clusters?${query}`)
      if (mine !== generation.current) return
      setResult({ key, data })
    } catch (failure) {
      if (mine === generation.current) setError(errorMessage(failure))
    } finally {
      if (mine === generation.current) setBusy(false)
    }
  }

  const names = new Map(view.groups?.map(g => [g.id, g.name]) ?? [])
  const latest = view.submissionVersions?.find(v => v.questionNo === questionNo)?.submissionRevision
  const shown = result?.key === key ? result.data : undefined
  const outdated = shown && (shown.stale || (latest !== undefined && latest !== shown.submissionRevision))

  return <section className="clusters" aria-label="答案歸類">
    <h2>答案歸類</h2>
    <p className="muted">以文字比對整理各組答案，只供參考，不會自動判分或更改搶答結果。</p>
    <label>題號<select value={questionNo} onChange={e => setQuestionNo(e.target.value)}>
      {view.questions.map(q => <option key={q} value={q}>第 {q} 題</option>)}
    </select></label>
    <label>比對方式<select value={match} onChange={e => setMatch(e.target.value as 'exact' | 'similar')}>
      <option value="similar">完全相同＋相近建議</option>
      <option value="exact">只看完全相同</option>
    </select></label>
    <button className="secondary" disabled={busy || !questionNo} onClick={() => { void analyze() }}>{busy ? '分析中…' : shown ? '重新分析' : '分析答案'}</button>
    {error && <p role="alert">{error}</p>}
    {shown && <>
      {outdated && <p role="status">答案已更新，請重新分析。</p>}
      {!shown.approximateComplete && shown.reason && <p role="status">{reasons[shown.reason] ?? '相近比對未完成。'}</p>}
      <p>共 {shown.totalCount} 份答案，{shown.exactGroups.length} 種寫法。</p>
      {shown.totalCount === 0 ? <p>這題還沒有組別送出答案。</p> : <table>
        <thead><tr><th>答案（正規化）</th><th>組數</th><th>組別與原文</th></tr></thead>
        <tbody>{shown.exactGroups.map(group => <tr key={group.normalized}>
          <td>{group.normalized}</td>
          <td>{group.answers.length}</td>
          <td>{group.answers.map(a => `${names.get(a.groupId) ?? '未知組別'}：${a.answerText}`).join('；')}</td>
        </tr>)}</tbody>
      </table>}
      {match === 'similar' && shown.approximateComplete && shown.suggestedGroups.some(g => g.length > 1) && <>
        <h3>相近答案建議</h3>
        <ul>{shown.suggestedGroups.filter(g => g.length > 1).map(g => <li key={g.join('|')}>{g.join(' ／ ')}</li>)}</ul>
      </>}
    </>}
  </section>
}
