import { describe, expect, it } from 'vitest'
import { createInitialState, submitVote, validateOption } from './poll'

describe('input validation', () => {
  it.each(['bento', 'noodles'])('accepts %s', (option) => {
    expect(validateOption(option)).toEqual({ ok: true, option })
  })
  it.each([null, undefined, '', '   ', '\t\n'])('rejects missing choice %j', (input) => {
    expect(validateOption(input)).toEqual({ ok: false, error: 'missing-selection' })
  })
  it.each(['rice', ' bento ', 1, {}, true, [], ['bento'], ['bento', 'noodles']])(
    'rejects invalid choice %j', (input) => {
      expect(validateOption(input)).toEqual({ ok: false, error: 'invalid-selection' })
    },
  )
  it('starts with zero counts and separate state objects', () => {
    const first = createInitialState()
    const second = createInitialState()
    expect(first).toEqual({ counts: { bento: 0, noodles: 0 }, selection: null, error: null, hasVoted: false })
    expect(first.counts).not.toBe(second.counts)
  })
})

describe('rejection and recovery', () => {
  const invalidCases: Array<[unknown, string]> = [
    [null, 'missing-selection'], [undefined, 'missing-selection'], ['', 'missing-selection'],
    [' \t', 'missing-selection'], ['rice', 'invalid-selection'], [1, 'invalid-selection'],
    [{}, 'invalid-selection'], [false, 'invalid-selection'], [[], 'invalid-selection'],
    [['bento'], 'invalid-selection'], [['bento', 'noodles'], 'invalid-selection'],
  ]
  describe.each([{ bento: 0, noodles: 0 }, { bento: 2, noodles: 1 }])('counts %j', (counts) => {
    it.each(invalidCases)('rejects %j with %s and no vote changes', (input, error) => {
      const state = { ...createInitialState(), counts, hasVoted: counts.bento > 0 }
      Object.freeze(state.counts)
      const next = submitVote(state, input)
      expect(next).toEqual({ ...state, error })
      expect(next.counts).toBe(state.counts)
      expect(Object.keys(next.counts)).toEqual(['bento', 'noodles'])
    })
  })
  it('recovers after an invalid submission', () => {
    const invalid = submitVote(createInitialState(), 'rice')
    const next = submitVote(invalid, 'noodles')
    expect(next).toMatchObject({ counts: { bento: 0, noodles: 1 }, error: null, hasVoted: true })
  })
  it('rejects unsafe increment without changing either count', () => {
    const state = { ...createInitialState(), counts: { bento: Number.MAX_SAFE_INTEGER, noodles: 1 }, selection: 'bento' as const, hasVoted: true }
    const next = submitVote(state, 'bento')
    expect(next).toEqual({ ...state, error: 'vote-failed' })
    expect(next.counts).toBe(state.counts)
  })
  it('accepts the last safe increment', () => {
    const state = { ...createInitialState(), counts: { bento: Number.MAX_SAFE_INTEGER - 1, noodles: 0 } }
    expect(submitVote(state, 'bento').counts.bento).toBe(Number.MAX_SAFE_INTEGER)
  })
})

describe('voting', () => {
  it.each(['bento', 'noodles'] as const)('adds exactly one vote to %s without mutating input', (option) => {
    const state = createInitialState()
    state.selection = option
    Object.freeze(state.counts)
    Object.freeze(state)
    const next = submitVote(state, option)
    expect(next.counts).toEqual({ bento: option === 'bento' ? 1 : 0, noodles: option === 'noodles' ? 1 : 0 })
    expect(state.counts).toEqual({ bento: 0, noodles: 0 })
    expect(next).toMatchObject({ selection: option, error: null, hasVoted: true })
  })
  it('accumulates the bento, noodles, bento sequence as 2:1', () => {
    let state = createInitialState()
    for (const option of ['bento', 'noodles', 'bento']) state = submitVote(state, option)
    expect(state.counts).toEqual({ bento: 2, noodles: 1 })
  })
})
