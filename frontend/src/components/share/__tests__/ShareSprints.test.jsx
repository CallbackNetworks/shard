import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ShareAnalytics, { hasAnalytics } from '../ShareAnalytics'

const day = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d }
const date = n => { const d = day(n); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-') }
const sprint = (id, over = {}) => ({ id, project: `Project ${id}`, name: `Sprint ${id}`, start: date(10), end: date(-10), total: 10, done: [day(8).toISOString(), day(2).toISOString()], ...over })
const cycle = (name, completed_tasks, total_tasks) => ({ cycle_id: name, name, completed_tasks, total_tasks })
const show = analytics => render(<ShareAnalytics analytics={analytics} bp="desktop" />)
const said = c => c.querySelector('p[data-rest]').textContent.replaceAll('\u00a0', ' ')

describe('the sprints on a share page', () => {
  // The picture waits for a width, and jsdom lays nothing out.
  beforeEach(() => { vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800) })
  afterEach(() => vi.restoreAllMocks())

  it('says how far it is, and how far behind', () => {
    const { container } = show({ sprints: [sprint('a')] })
    expect(said(container)).toBe('Sprint a: 2 of 10 tasks done, 10 days left, 3 tasks behind.')
    expect(screen.getByText('On-time pace')).toBeTruthy()
  })

  it('counts what was finished after the end of one that ran over', () => {
    const { container } = show({ sprints: [sprint('a', { start: date(20), end: date(5), total: 3, done: [day(1).toISOString()] })] })
    expect(said(container)).toMatch(/^Sprint a: 1 of 3 tasks done, ended /)
    expect(screen.getByText('Today')).toBeTruthy()
  })

  it('reads a day off the line, and lets go of it on Escape', () => {
    const { container } = show({ sprints: [sprint('a')] })
    const line = screen.getByRole('slider', { name: 'Unfinished tasks, day by day' })
    fireEvent.keyDown(line, { key: 'Home' })
    expect(said(container)).toMatch(/: 10 unfinished\.$/)
    expect(fireEvent.keyDown(line, { key: 'Escape' })).toBe(false)
    expect(said(container)).toMatch(/^Sprint a/)
  })

  it('draws no line where nothing moved, and no pace without an end', () => {
    const { container, rerender } = show({ sprints: [sprint('a', { done: [] })] })
    expect(screen.queryByRole('slider')).toBeNull()
    expect(said(container)).toMatch(/0 of 10 tasks done/)
    rerender(<ShareAnalytics analytics={{ sprints: [sprint('b', { end: null })] }} bp="desktop" />)
    expect(screen.getByRole('slider')).toBeTruthy()
    expect(screen.queryByText('On-time pace')).toBeNull()
  })

  it('draws a dash for each task of the sprints before it, the newest first', () => {
    const { container } = show({ sprints: [], velocity: [{ id: 'a', project: 'A', cycles: [cycle('Week 1', 4, 5), cycle('Week 2', 4, 4)] }] })
    const rows = screen.getAllByRole('listitem')
    expect(rows.map(r => r.textContent)).toEqual(['Week 24 of 4', 'Week 14 of 5'])
    expect(rows.map(r => [r.querySelectorAll('b').length, r.querySelectorAll('b[data-done]').length])).toEqual([[4, 4], [5, 4]])
    expect(container.querySelector('p[data-rest]')).toBeNull()
  })

  it('makes one bar of two parts where a dash a task would be dust', () => {
    show({ velocity: [{ id: 'a', project: 'A', cycles: [cycle('Big', 80, 120), cycle('Bigger', 90, 130)] }] })
    expect(screen.getAllByRole('listitem').map(r => r.querySelectorAll('b').length)).toEqual([2, 2])
  })

  it('names the projects where there are several, and leaves out one past sprint alone', () => {
    show({ sprints: [sprint('a'), sprint('b')], velocity: [{ id: 'c', project: 'Project c', cycles: [cycle('Only', 1, 2)] }] })
    expect(screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent)).toEqual(['Project a', 'Project b'])
    expect(hasAnalytics({ velocity: [{ id: 'c', project: 'C', cycles: [cycle('Only', 1, 2)] }] })).toBe(false)
  })
})
