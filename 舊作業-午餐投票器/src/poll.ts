export const QUESTION = '今天午餐要吃什麼？'
export const OPTIONS = [
  { id: 'bento', label: '便當' },
  { id: 'noodles', label: '麵' },
] as const

export type OptionId = (typeof OPTIONS)[number]['id']
export type PollError = 'missing-selection' | 'invalid-selection' | 'vote-failed'
export interface PollState {
  counts: Record<OptionId, number>
  selection: OptionId | null
  error: PollError | null
  hasVoted: boolean
}
export const ERROR_MESSAGES: Record<PollError, string> = {
  'missing-selection': '請先選擇一個午餐選項再投票。',
  'invalid-selection': '投票選項無效，請只選擇便當或麵其中一項。',
  'vote-failed': '投票未完成，請稍後再試。',
}
export function createInitialState(): PollState {
  return { counts: { bento: 0, noodles: 0 }, selection: null, error: null, hasVoted: false }
}
type Validation = { ok: true; option: OptionId } | { ok: false; error: PollError }
export function validateOption(input: unknown): Validation {
  if (input == null || (typeof input === 'string' && input.trim() === '')) {
    return { ok: false, error: 'missing-selection' }
  }
  if (input === 'bento' || input === 'noodles') return { ok: true, option: input }
  return { ok: false, error: 'invalid-selection' }
}

export function submitVote(state: PollState, input: unknown): PollState {
  const choice = validateOption(input)
  if (!choice.ok) return { ...state, error: choice.error }
  const currentCount = state.counts[choice.option]
  if (!Number.isSafeInteger(currentCount) || currentCount < 0 || currentCount >= Number.MAX_SAFE_INTEGER) {
    return { ...state, error: 'vote-failed' }
  }
  return {
    ...state,
    counts: { ...state.counts, [choice.option]: state.counts[choice.option] + 1 },
    error: null,
    hasVoted: true,
  }
}
