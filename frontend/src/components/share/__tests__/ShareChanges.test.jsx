import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ShareChanges from '../ShareChanges'

// The reader's own day, as the server writes it down.
const on = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
const event = (ago, kind, title, project_id = 'p1') => ({ day: on(ago), kind, id: `${ago}-${title}`, title, project_id })
const many = (ago, n, kind = 'created') => Array.from({ length: n }, (_, i) => event(ago, kind, `Task ${ago}-${i}`))
const one = [{ id: 'p1', name: 'Relay' }], two = [...one, { id: 'p2', name: 'Beacon' }]
const show = (events, { cut = false, projects = one } = {}) => render(<ShareChanges changes={{ events, cut }} projects={projects} />)

describe('ShareChanges', () => {
  it('says what became of which task, by day', () => {
    const { container } = show([event(0, 'done', 'Ship it'), event(1, 'failed', 'Load test')])
    expect([...container.querySelectorAll('section')].map(s => s.textContent)).toEqual(['TodayDoneShip it', 'YesterdayFailedLoad test'])
  })

  it('names the project only where there are several', () => {
    const { unmount } = show([event(0, 'done', 'Ship it', 'p2')])
    expect(screen.queryByText('Beacon')).toBeNull()
    unmount()
    show([event(0, 'done', 'Ship it', 'p2')], { projects: two })
    expect(screen.getByText('Beacon')).toBeTruthy()
  })

  it('folds a long list into a number, and opens it', () => {
    show(many(0, 9))
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: '4 more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(9)
  })

  it('gives no number where not everything was sent', () => {
    show(many(0, 80), { cut: true })
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(80)
  })

  it('opens earlier days a screen at a time and puts the reader at the first of them', () => {
    show([1, 2, 3, 4, 5, 6, 7, 8].flatMap(d => many(d, 4)))
    const days = () => screen.getAllByRole('heading', { level: 3 })
    expect(days()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier' }))
    expect(days()).toHaveLength(6)
    expect(document.activeElement).toBe(days()[3])
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier' }))
    expect(days()).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(days()).toHaveLength(3)
  })

  it('says that there is more only at the end of a list that was cut', () => {
    const news = [1, 2, 3, 4, 5].flatMap(d => many(d, 4)), more = 'Earlier changes are not listed.'
    const { unmount } = show(news, { cut: true })
    expect(screen.queryByText(more)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier' }))
    expect(screen.getByText(more)).toBeTruthy()
    unmount()
    show(news)
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier' }))
    expect(screen.queryByText(more)).toBeNull()
  })
})

describe('the date of a day', () => {
  it('carries its year only where the day and month could be another\'s', () => {
    show([event(20, 'done', 'Lately'), event(400, 'done', 'Long ago')])
    const [near, far] = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
    expect(near).not.toMatch(/\d{4}/)
    expect(far).toMatch(/\d{4}/)
  })
})
