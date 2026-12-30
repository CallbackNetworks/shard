import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ShareWork from '../ShareWork'

// Noon, so that a day is the same day whatever the hour the suite runs at.
const day = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d.toISOString() }
const project = {
  id: 'p1', name: 'Relay', total_tasks: 3, done_tasks: 1,
  tasks: [
    { id: 'a', title: 'Shipped', status: 'done', due_date: day(-9) },
    { id: 'b', title: 'Broken', status: 'failed', due_date: day(-9) },
    { id: 'c', title: 'Moving', status: 'in_progress', due_date: day(-3), description: 'Why it matters', blocked_by: [{ id: 'z', title: 'Gate' }] },
  ],
}

describe('ShareWork', () => {
  it('puts open work first, and only open work can be late', () => {
    render(<ShareWork project={project} token="t" />)
    const rows = screen.getAllByRole('listitem').map(li => li.textContent)
    expect(rows[0]).toContain('Moving')
    expect(rows[0]).toContain('3 days late')
    expect(rows[2]).toContain('Shipped')
    expect(screen.getAllByText(/late/)).toHaveLength(1)
  })

  it('opens a task in place, and leaves one with nothing more to say alone', () => {
    render(<ShareWork project={project} token="t" />)
    expect(screen.queryByText('Why it matters')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Moving/ }))
    expect(screen.getByText('Why it matters')).toBeTruthy()
    expect(screen.getByText('Needed first: Gate')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Shipped/ })).toBeNull()
  })

  it('names only the tasks the link names, and says the time in words', () => {
    const tasks = [
      { id: 'd', title: 'Elsewhere', status: 'todo', blocking: [{ id: 'x', title: null }] },
      { id: 'e', title: 'Timed', status: 'todo', blocking: [{ id: 'x', title: null }, { id: 'y', title: 'Next' }], time_spent: 130, time_estimate: 90 },
    ]
    render(<ShareWork project={{ ...project, tasks }} token="t" />)
    expect(screen.queryByRole('button', { name: /Elsewhere/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Timed/ }))
    expect(screen.getByText('Needed for: Next')).toBeTruthy()
    expect(screen.getByText('2h 10m spent')).toBeTruthy()
    expect(screen.getByText('1h 30m estimated')).toBeTruthy()
  })
})
