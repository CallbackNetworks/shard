import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ShareAnalytics, { hasAnalytics } from '../ShareAnalytics'

const at = n => new Date(Date.now() - n * 86400000).toISOString()
const day = (n, count = 1) => ({ date: at(n).slice(0, 10), count })
const week = (came_in, finished, failed, open) => ({ to: at(0), came_in, finished, failed, open })
const pile = (over = {}) => ({
  state: 'up', tasks: 9, open: 4, finished: 4, failed: 1, net: 1, recent: { came_in: 5, finished: 3, failed: 1 },
  recent_from: at(27), from: at(182), now: at(0), open_before: 3, first: null, weeks: [week(5, 3, 1, 4)], ...over,
})
const named = (n, days) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Project ${i}`, days: days(i) }))

describe('ShareAnalytics', () => {
  it('says what came in and what left over the last four weeks', () => {
    render(<ShareAnalytics analytics={{ pile: pile() }} bp="desktop" />)
    expect(screen.getByText('Unfinished work')).toBeTruthy()
    expect(screen.getByText(/5 came in, 3 finished, 1 failed/)).toBeTruthy()
  })

  it('names the first day that was counted', () => {
    render(<ShareAnalytics analytics={{ pile: pile({ recent_from: new Date(2026, 11, 1).toISOString() }) }} bp="desktop" />)
    expect(screen.getByText(/^Since Dec\s1: /)).toBeTruthy()
  })

  it('says the week being read on the same line, and goes back to the four weeks', () => {
    // The picture waits for a width, and jsdom lays nothing out.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    const { container } = render(<ShareAnalytics analytics={{ pile: pile() }} bp="desktop" />)
    const said = container.querySelector('p > span')
    const picture = screen.getByRole('slider')
    fireEvent.keyDown(picture, { key: 'ArrowLeft' })
    // A count and what it counts stay on one line.
    // Marked, so that it stays in sight while the picture is scrolled.
    expect(said.parentElement.hasAttribute('data-reading')).toBe(true)
    expect(said.textContent).toMatch(/^The week to .*5\u00a0came\u00a0in, 3\u00a0finished, 1\u00a0failed, 4\u00a0left\u00a0unfinished/)
    fireEvent.keyDown(picture, { key: 'Escape' })
    expect(said.textContent).toMatch(/^Since /)
    expect(said.parentElement.hasAttribute('data-reading')).toBe(false)
    vi.restoreAllMocks()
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

  it('starts the rows at the week the pile starts', () => {
    const analytics = { pile: pile({ weeks: Array.from({ length: 5 }, () => week(1, 0, 0, 1)) }), by_project: named(3, i => [day(i * 25)]) }
    render(<ShareAnalytics analytics={analytics} bp="desktop" />)
    const weeks = screen.getByRole('slider', { name: 'Updates, week by week' })
    expect(weeks.getAttribute('aria-valuemax')).toBe('5')
    // The third was last updated before that, so there is no row for it to have.
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('reads one week off in every row, and lets go of it on Escape before anything else hears it', () => {
    render(<ShareAnalytics analytics={{ by_project: named(2, i => [day(0, i + 1)]) }} bp="desktop" />)
    const weeks = screen.getByRole('slider', { name: 'Updates, week by week' })
    fireEvent.keyDown(weeks, { key: 'ArrowLeft' })
    expect(screen.getByText('2 in 1 day')).toBeTruthy()
    expect(fireEvent.keyDown(weeks, { key: 'Escape' })).toBe(false)
    expect(screen.queryByText('2 in 1 day')).toBeNull()
    // Nothing held: the key is the panel's.
    expect(fireEvent.keyDown(weeks, { key: 'Escape' })).toBe(true)
  })

  it('lets go of a week read by a finger or a mouse, which never gave it the keyboard', () => {
    render(<ShareAnalytics analytics={{ by_project: named(2, i => [day(0, i + 1)]) }} bp="desktop" />)
    const weeks = screen.getByRole('slider')
    weeks.getBoundingClientRect = () => ({ left: 0, width: 260 })
    const reads = () => { fireEvent.pointerMove(weeks, { clientX: 255, pointerType: 'touch' }); return screen.queryByText('2 in 1 day') }
    expect(reads()).toBeTruthy()
    fireEvent.pointerDown(screen.getByText('Updates by project'))
    expect(screen.queryByText('2 in 1 day')).toBeNull()
    expect(reads()).toBeTruthy()
    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(false)
    expect(screen.queryByText('2 in 1 day')).toBeNull()
    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true)
  })

  it('keeps a long list behind one line', () => {
    render(<ShareAnalytics analytics={{ by_project: named(12, () => [day(0)]) }} bp="desktop" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 more projects' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer projects' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(8)
  })
})
