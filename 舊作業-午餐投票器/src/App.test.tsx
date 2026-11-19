import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import * as poll from './poll'

afterEach(() => vi.restoreAllMocks())

describe('lunch poll', () => {
  it('shows the question and two unselected choices with no initial results', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: '今天午餐要吃什麼？' })).toBeVisible()
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(screen.getByRole('radio', { name: '便當' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: '麵' })).not.toBeChecked()
    expect(screen.queryByRole('region', { name: '目前票數' })).not.toBeInTheDocument()
  })
  it('switches selection without voting, then shows both counts including zero', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('radio', { name: '便當' }))
    await user.click(screen.getByRole('radio', { name: '麵' }))
    expect(screen.getByRole('radio', { name: '便當' })).not.toBeChecked()
    expect(screen.queryByRole('region', { name: '目前票數' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '投票' }))
    expect(screen.getByText('便當：0 票')).toBeVisible()
    expect(screen.getByText('麵：1 票')).toBeVisible()
    expect(screen.getByRole('radio', { name: '麵' })).toBeChecked()
  })
  it('counts bento, noodles, bento and repeated explicit submissions', async () => {
    const user = userEvent.setup()
    render(<App />)
    for (const label of ['便當', '麵', '便當']) {
      await user.click(screen.getByRole('radio', { name: label }))
      await user.click(screen.getByRole('button', { name: '投票' }))
    }
    expect(screen.getByText('便當：2 票')).toBeVisible()
    expect(screen.getByText('麵：1 票')).toBeVisible()
    await user.dblClick(screen.getByRole('button', { name: '投票' }))
    expect(screen.getByText('便當：4 票')).toBeVisible()
  })
  it('starts fresh after unmount and remount', async () => {
    const user = userEvent.setup()
    const first = render(<App />)
    await user.click(screen.getByRole('radio', { name: '便當' }))
    await user.click(screen.getByRole('button', { name: '投票' }))
    first.unmount()
    render(<App />)
    expect(screen.queryByRole('region', { name: '目前票數' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '便當' })).not.toBeChecked()
    await user.click(screen.getByRole('radio', { name: '麵' }))
    await user.click(screen.getByRole('button', { name: '投票' }))
    expect(screen.getByText('便當：0 票')).toBeVisible()
    expect(screen.getByText('麵：1 票')).toBeVisible()
  })
  it('keeps two App instances independent', async () => {
    const user = userEvent.setup()
    const first = render(<App />)
    const second = render(<App />)
    const a = within(first.container)
    const b = within(second.container)
    await user.click(a.getByRole('radio', { name: '便當' }))
    await user.click(a.getByRole('button', { name: '投票' }))
    expect(b.queryByRole('region', { name: '目前票數' })).not.toBeInTheDocument()
    await user.click(b.getByRole('radio', { name: '麵' }))
    await user.click(b.getByRole('button', { name: '投票' }))
    expect(a.getByText('便當：1 票')).toBeVisible()
    expect(a.getByText('麵：0 票')).toBeVisible()
    expect(b.getByText('便當：0 票')).toBeVisible()
    expect(b.getByText('麵：1 票')).toBeVisible()
  })
})

describe('error feedback', () => {
  it('rejects an empty submission and recovers with exactly one vote', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: '投票' }))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('請先選擇一個午餐選項再投票。')
    expect(screen.getByRole('group', { name: '你的午餐選擇' })).toHaveAttribute('aria-describedby', alert.id)
    expect(screen.queryByRole('region', { name: '目前票數' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: '麵' }))
    await user.click(screen.getByRole('button', { name: '投票' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('便當：0 票')).toBeVisible()
    expect(screen.getByText('麵：1 票')).toBeVisible()
    expect(screen.getByRole('region', { name: '目前票數' })).toHaveAttribute('aria-live', 'polite')
  })

  it.each(['missing-selection', 'invalid-selection', 'vote-failed'] as const)(
    'preserves existing results on %s and recovers', async (error) => {
      const user = userEvent.setup()
      const transition = vi.spyOn(poll, 'submitVote')
      render(<App />)
      for (const choice of ['便當', '麵', '便當']) {
        await user.click(screen.getByRole('radio', { name: choice }))
        await user.click(screen.getByRole('button', { name: '投票' }))
      }
      transition.mockImplementation((state) => ({ ...state, error }))
      await user.click(screen.getByRole('button', { name: '投票' }))
      expect(screen.getByRole('alert')).toHaveTextContent(poll.ERROR_MESSAGES[error])
      expect(screen.getByText('便當：2 票')).toBeVisible()
      expect(screen.getByText('麵：1 票')).toBeVisible()
      transition.mockRestore()
      await user.click(screen.getByRole('radio', { name: '麵' }))
      await user.click(screen.getByRole('button', { name: '投票' }))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByText('便當：2 票')).toBeVisible()
      expect(screen.getByText('麵：2 票')).toBeVisible()
    },
  )
})

