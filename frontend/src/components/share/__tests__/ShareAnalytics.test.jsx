import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ShareAnalytics, { hasAnalytics } from '../ShareAnalytics'

const at = n => new Date(Date.now() - n * 86400000).toISOString()
const day = (n, count = 1) => ({ date: at(n).slice(0, 10), count })
const week = (came_in, finished, failed, open) => ({ to: at(0), came_in, finished, failed, open })
const pile = (over = {}) => ({
  state: 'up', tasks: 9, open: 4, finished: 4, failed: 1, net: 1, recent: { came_in: 5, finished: 3, failed: 1 },
  from: at(182), now: at(0), open_before: 3, first: null, weeks: [week(5, 3, 1, 4)], ...over,
})
const named = (n, days) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Project ${i}`, days: days(i) }))

describe('ShareAnalytics', () => {
  it('says what came in and what left over the last four weeks', () => {
    render(<ShareAnalytics analytics={{ pile: pile() }} bp="desktop" />)
    expect(screen.getByText('Unfinished work')).toBeTruthy()
    expect(screen.getByText(/5 came in, 3 finished, 1 failed/)).toBeTruthy()
  })

  it('draws no pile that never moved', () => {
    expect(hasAnalytics({ pile: pile({ weeks: [week(0, 0, 0, 3)] }) })).toBe(false)
    expect(hasAnalytics({ pile: null })).toBe(false)
  })

  it('leaves the rows out for one project, whose weeks the strip already shows', () => {
    const { rerender } = render(<ShareAnalytics analytics={{ by_project: named(1, () => [day(0)]) }} bp="desktop" />)
    expect(screen.queryByText('Updates by project')).toBeNull()
    rerender(<ShareAnalytics analytics={{ by_project: named(2, i => [day(i * 20)]) }} bp="desktop" />)
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Project 0today', 'Project 12 weeks ago'])
  })

  it('reads one week off in every row, and lets go of it on Escape before anything else hears it', () => {
    render(<ShareAnalytics analytics={{ by_project: named(2, i => [day(0, i + 1)]) }} bp="desktop" />)
    const weeks = screen.getByRole('slider', { name: 'Updates, week by week' })
    fireEvent.keyDown(weeks, { key: 'ArrowLeft' })
    expect(screen.getByText('2 updates')).toBeTruthy()
    expect(fireEvent.keyDown(weeks, { key: 'Escape' })).toBe(false)
    expect(screen.queryByText('2 updates')).toBeNull()
    // Nothing held: the key is the panel's.
    expect(fireEvent.keyDown(weeks, { key: 'Escape' })).toBe(true)
  })

  it('keeps a long list behind one line', () => {
    render(<ShareAnalytics analytics={{ by_project: named(12, () => [day(0)]) }} bp="desktop" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 more projects' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(12)
  })
})
