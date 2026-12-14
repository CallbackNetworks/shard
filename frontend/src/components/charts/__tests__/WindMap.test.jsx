import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import WindMap, { cellsOf, scopeOf } from '../WindMap'

const task = (id, status, extra = {}) => ({ id, title: id, status, ...extra })
const project = (id, tasks, lastActive = 5) => ({ id, name: id, tasks, lastActive })

describe('cellsOf', () => {
  it('leaves out a project with no tasks', () => {
    expect(cellsOf([project('empty', []), project('a', [task('t', 'todo')])], 960, 560).map(c => c.id)).toEqual(['a'])
  })

  it('puts recent work near the centre and still work further out', () => {
    const { cx, cy } = scopeOf(960, 560)
    const [recent, still] = ['recent', 'still'].map(id =>
      cellsOf([project(id, [task('t', 'todo')], id === 'recent' ? 0 : 90)], 960, 560)[0])
    const dist = c => Math.hypot(c.x - cx, c.y - cy)
    expect(dist(recent)).toBeLessThan(dist(still))
  })

  it('drives the storm of a project with overdue work hardest', () => {
    const late = task('late', 'todo', { due_date: '2000-01-01T00:00:00Z' })
    const [lateCell] = cellsOf([project('a', [late])], 960, 560)
    const [openCell] = cellsOf([project('a', [task('t', 'todo')])], 960, 560)
    expect(lateCell.late).toBe(1)
    expect(lateCell.peak).toBeGreaterThan(openCell.peak)
  })

  it('keeps a finished project the calmest', () => {
    const [done] = cellsOf([project('a', [task('t', 'done')])], 960, 560)
    const [open] = cellsOf([project('a', [task('t', 'todo')])], 960, 560)
    expect(done.peak).toBeLessThan(open.peak)
  })
})

describe('WindMap', () => {
  it('describes every storm for a screen reader', () => {
    render(<WindMap projects={[project('Alpha', [task('a', 'todo'), task('b', 'done')])]} />)
    expect(screen.getByRole('img', { name: 'Alpha: 1 open of 2 tasks' })).toBeTruthy()
  })
})
