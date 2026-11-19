import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { createInitialState, ERROR_MESSAGES, OPTIONS, QUESTION, submitVote } from './poll'

export default function App() {
  const [state, setState] = useState(createInitialState)
  const id = useId()
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const choices = new FormData(event.currentTarget).getAll('lunch')
    const input: unknown = choices.length > 1 ? choices : choices[0]
    setState((current) => submitVote(current, input))
  }

  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col px-6 py-10 sm:py-16">
      <header className="mb-16 flex items-center gap-3 text-sm font-semibold text-emerald-950">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-emerald-800 text-lg text-white">✓</span>
        午餐小投票
        <span className="ml-auto text-xs font-normal tracking-widest text-stone-500">LUNCH POLL</span>
      </header>

      <section className="flex-1" aria-labelledby={`${id}-title`}>
        <p className="mb-4 text-xs font-semibold tracking-[0.2em] text-emerald-800">今天，選一個喜歡的。</p>
        <h1 id={`${id}-title`} className="text-3xl font-bold leading-snug tracking-tight text-emerald-950 sm:text-4xl">{QUESTION}</h1>
        <p className="mt-4 text-sm leading-7 text-stone-600">選擇你的午餐，投下一票，看看目前的結果。</p>

        <form className="mt-10" onSubmit={handleSubmit} noValidate>
          <fieldset aria-describedby={state.error ? `${id}-error` : undefined}>
            <legend className="mb-4 text-sm font-medium text-stone-600">你的午餐選擇</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {OPTIONS.map((option) => (
                <label key={option.id} className="choice-card flex cursor-pointer items-center gap-4 rounded-2xl border border-stone-300 bg-white px-5 py-7 transition-colors has-checked:border-emerald-700 has-checked:bg-emerald-50">
                  <span aria-hidden="true" className="text-3xl">{option.id === 'bento' ? '🍱' : '🍜'}</span>
                  <span className="text-lg font-semibold text-emerald-950">{option.label}</span>
                  <input
                    className="ml-auto size-5 accent-emerald-800"
                    type="radio"
                    name="lunch"
                    value={option.id}
                    checked={state.selection === option.id}
                    onChange={() => setState((current) => ({ ...current, selection: option.id }))}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {state.error && <p id={`${id}-error`} role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{ERROR_MESSAGES[state.error]}</p>}
          <button type="submit" className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl bg-emerald-800 px-6 py-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800">
            投票 <span aria-hidden="true">→</span>
          </button>
          <p className="mt-4 text-center text-xs leading-6 text-stone-500">每次選一項，可再次投票。重新整理後，票數會歸零。</p>
        </form>

        {state.hasVoted && (
          <section aria-labelledby={`${id}-results`} aria-live="polite" className="mt-10 rounded-2xl border border-emerald-900/10 bg-white/70 p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 id={`${id}-results`} className="font-semibold text-emerald-950">目前票數</h2>
              <span className="text-xs text-stone-500">每一票，都算數</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {OPTIONS.map((option) => (
                <p key={option.id} className="rounded-lg bg-emerald-50 px-4 py-4 font-medium tabular-nums text-emerald-950">{option.label}：{state.counts[option.id]} 票</p>
              ))}
            </div>
          </section>
        )}
      </section>

      <footer className="mt-14 border-t border-stone-300/60 pt-5 text-xs text-stone-500">簡單選擇，好好吃飯。</footer>
    </main>
  )
}
