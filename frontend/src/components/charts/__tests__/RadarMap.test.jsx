import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import RadarMap, { BANDS, cellsOf, levelAt, scopeOf } from '../RadarMap'

const task = (id, status, extra = {}) => ({ id, title: id, status, ...extra })
const project = (id, tasks, lastActive = 5) => ({ id, name: id, tasks, lastActive })

describe('cellsOf', () => {
  it('leaves out a project with no tasks', () => {
    expect(cellsOf([project('empty', []), project('a', [task('t', 'todo')])], 960, 560).map(c => c.id)).toEqual(['a'])
  })

  it('puts recent work near the centre and still work out on the rings', () => {
    const { cx, cy } = scopeOf(960, 560)
    const [recent, still] = ['recent', 'still'].map(id =>
      cellsOf([project(id, [task('t', 'todo')], id === 'recent' ? 0 : 90)], 960, 560)[0])
    const dist = c => Math.hypot(c.x - cx, c.y - cy)
    expect(dist(recent)).toBeLessThan(dist(still))
  })

  it('lifts the core of a cell with overdue work into the last band', () => {
    const late = task('late', 'todo', { due_date: '2000-01-01T00:00:00Z' })
    const [c] = cellsOf([project('a', [late])], 960, 560)
    expect(levelAt([c], c.x, c.y)).toBe(BANDS.length)
  })

  it('keeps a finished project in the lightest band', () => {
    const [c] = cellsOf([project('a', [task('t', 'done')])], 960, 560)
    expect(levelAt([c], c.x, c.y)).toBe(1)
  })
})

describe('RadarMap', () => {
  it('describes every cell for a screen reader', () => {
    render(<RadarMap look="iso" projects={[project('Alpha', [task('a', 'todo'), task('b', 'done')])]} />)
    expect(screen.getByRole('img', { name: 'Alpha: 1 open of 2 tasks' })).toBeTruthy()
  })
})
