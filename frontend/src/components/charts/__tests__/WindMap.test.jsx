import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import WindMap, { cellsOf, placeLabels, scopeOf } from '../WindMap'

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

  it('makes each storm a button the keyboard can open', () => {
    const opened = []
    render(<WindMap projects={[project('Alpha', [task('a', 'todo'), task('b', 'done')])]} onOpen={id => opened.push(id)} />)
    const storm = screen.getByRole('button', { name: /^Alpha: / })
    expect(storm.getAttribute('tabindex')).toBe('0')
    fireEvent.keyDown(storm, { key: 'Enter' })
    expect(opened).toEqual(['Alpha'])
  })
})

describe('WindMap on a phone', () => {
  it('names each storm on the map and lists its counts underneath', () => {
    const opened = []
    const { container } = render(
      <WindMap compact projects={[project('Alpha', [task('a', 'todo'), task('b', 'done')])]} onOpen={id => opened.push(id)} />,
    )
    expect(container.querySelector('svg text').textContent).toBe('ALPHA')
    const row = container.querySelector('.kt-wind-list button')
    expect(row.textContent).toContain('Alpha')
    expect(row.textContent).toMatch(/01\/02/)
    fireEvent.click(row)
    expect(opened).toEqual(['Alpha'])
  })
})

describe('placeLabels', () => {
  const box = (a, b) => Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y)
  const cross = (a, b, c, d) => {
    const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
  }

  it('keeps crowded labels apart, their leaders uncrossed, and inside the frame', () => {
    const projects = Array.from({ length: 9 }, (_, i) => ({
      id: `p${i}`, name: `Project number ${i}`, lastActive: i * 3, heat: i,
      tasks: Array.from({ length: 3 + i }, (_, k) => ({ id: `t${i}-${k}`, status: k % 2 ? 'done' : 'todo' })),
    }))
    const cells = cellsOf(projects, 960, 560, { size: 1.6, spread: 1, edge: 1 })
    const spots = placeLabels(cells, cells.map(() => 160), 960, 560)
    for (let i = 0; i < cells.length; i++) {
      const s = spots[i]
      expect(s.box.x).toBeGreaterThanOrEqual(0)
      expect(s.box.x + s.box.w).toBeLessThanOrEqual(960)
      for (let j = i + 1; j < cells.length; j++) {
        expect(box(s.box, spots[j].box)).toBe(false)
        expect(cross([cells[i].x, cells[i].y], s.end, [cells[j].x, cells[j].y], spots[j].end)).toBe(false)
      }
    }
  })
})

describe('storm strength', () => {
  const tasks = (open, done, failed = 0) => [
    ...Array.from({ length: open }, (_, i) => ({ id: `o${i}`, status: 'todo' })),
    ...Array.from({ length: done }, (_, i) => ({ id: `d${i}`, status: 'done' })),
    ...Array.from({ length: failed }, (_, i) => ({ id: `f${i}`, status: 'failed' })),
  ]
  it('follows how much work is open, not what share of a project is', () => {
    const cells = cellsOf([
      { id: 'young', name: 'Young', tasks: tasks(3, 0) },
      { id: 'big', name: 'Big', tasks: tasks(20, 100) },
    ], 960, 560)
    const by = Object.fromEntries(cells.map(c => [c.id, c]))
    expect(by.big.peak).toBeGreaterThan(by.young.peak)
  })
  it('turns harder for failed work, which is not counted as open', () => {
    const [c] = cellsOf([{ id: 'p', name: 'P', tasks: tasks(2, 5, 3) }], 960, 560)
    expect(c.failed).toBe(3)
    expect(c.open).toBe(2)
    expect(c.peak).toBe(5)
  })
})
