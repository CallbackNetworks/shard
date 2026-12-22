import { describe, expect, it } from 'vitest'
import { AXIS, planLand } from '../terrain'
import { camera, project, stand } from '../camera'

const now = new Date('2026-12-22T09:00:00')
const task = (due, extra = {}) => ({ id: due + Math.random(), status: 'todo', due_date: due, created_at: '2026-11-01T00:00:00Z', ...extra })
const late = n => Array.from({ length: n }, (_, i) => task(`2026-09-${String(i + 1).padStart(2, '0')}T00:00:00Z`))

describe('planLand', () => {
  it('piles up what is late, on the day it was due', () => {
    const land = planLand([{ id: 'a', name: 'A', tasks: late(8) }], now)
    expect(land.basis).toBe('due')
    expect(land.rows[0].xs).toHaveLength(8)
    expect(land.x(land.start)).toBe(0)
    expect(land.x(land.end)).toBe(AXIS)
  })

  it('leaves out what is finished, failed or not due yet', () => {
    const tasks = [...late(6), task('2026-09-20T00:00:00Z', { status: 'done' }), task('2026-09-20T00:00:00Z', { status: 'failed' }), task('2027-02-01T00:00:00Z')]
    expect(planLand([{ id: 'a', name: 'A', tasks }], now).rows[0].xs).toHaveLength(6)
  })

  it('draws the same land for the same work', () => {
    const projects = [{ id: 'a', name: 'A', tasks: late(7) }]
    expect(planLand(projects, now).rows).toEqual(planLand(projects, now).rows)
  })

  // Plenty of people never set a due date. Their land is what has been waiting, by
  // when it was written down, rather than an empty plain.
  it('falls back to when work was written down when almost nothing has a date', () => {
    const land = planLand([{ id: 'a', name: 'A', tasks: Array.from({ length: 9 }, () => task(null)) }], now)
    expect(land.basis).toBe('added')
    expect(land.rows[0].xs).toHaveLength(9)
  })

  it('stands recent pile-ups in front of old ones', () => {
    const old = { id: 'old', name: 'Old', tasks: Array.from({ length: 4 }, (_, i) => task(`2026-07-0${i + 1}T00:00:00Z`)) }
    const recent = { id: 'new', name: 'New', tasks: late(4) }
    const { rows } = planLand([recent, old], now)
    expect(rows.map(r => r.id)).toEqual(['old', 'new'])
    expect(rows[0].z).toBeLessThan(rows[1].z)
  })

  it('has no rows, and does not throw, for nothing at all', () => {
    expect(planLand([], now).rows).toEqual([])
    expect(planLand([{ id: 'a', name: 'A' }], now).rows).toEqual([])
  })

  it('does not let one ancient task stretch the axis over years', () => {
    const { start } = planLand([{ id: 'a', name: 'A', tasks: [...late(6), task('2019-01-01T00:00:00Z')] }], now)
    expect(new Date(start).getUTCFullYear()).toBeGreaterThanOrEqual(2025)
  })
})

it('keeps the whole time axis inside the window', () => {
  const box = { w: 1680, h: 992, foot: 740, inset: 200, small: false, project: false, hero: 992 }
  const c = camera(stand([6, 1, 3], { wide: true }), box)
  const [a] = project(c, 0, 0, 7.5), [b] = project(c, AXIS, 0, 7.5)
  expect(a).toBeGreaterThan(200)
  expect(b).toBeLessThan(1680)
})
