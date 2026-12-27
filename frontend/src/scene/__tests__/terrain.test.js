import { describe, expect, it } from 'vitest'
import { AXIS, landFrom, planLand } from '../terrain'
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

// Where a mountain stands is worked out twice: here, and on the server for a share page,
// which holds only part of the range (`services/land.py`, ADR-0195). The same table as
// `CASES` in backend/tests/test_land.py; change both or one of them fails.
// [name, now, { project: [[status, due, written down], ...] }, basis, start, { project: [z, standing] }]
// `due` and `written down` are days from today; a project with no row has z null.
const fill = (n, at) => Array.from({ length: n }, (_, i) => at(i))
const CASES = [
  ['late work piles up where it was due', '2026-12-21T12:00:00Z',
    { a: fill(8, i => ['todo', -100 + i, -120]) },
    'due', '2026-09-01', { a: [3, 8] }],
  ['with little dated, when work was written down', '2026-12-21T12:00:00Z',
    { a: [['todo', -30, -40], ['todo', -20, -40], ['todo', null, -40], ['in_progress', null, -38]], b: [['todo', null, -10], ['todo', null, -9]] },
    'added', '2026-11-01', { a: [0.2, 4], b: [5.8, 2] }],
  ['finished and failed work is not waited on', '2026-12-21T12:00:00Z',
    { a: [...fill(6, i => ['todo', -50 + i, -60]), ['done', -70, -80], ['failed', -75, -80]] },
    'due', '2026-11-01', { a: [3, 6] }],
  ['what is due later is not standing yet', '2026-12-21T12:00:00Z',
    { a: [...fill(6, i => ['todo', -50 + i, -60]), ['todo', 14, -5]] },
    'due', '2026-11-01', { a: [3, 6] }],
  ['older pile-ups stand further back', '2026-12-21T12:00:00Z',
    { new: fill(3, i => ['todo', -6 + i, -20]), old: fill(3, i => ['todo', -90 + i, -95]), mid: fill(3, i => ['todo', -45 + i, -50]) },
    'due', '2026-09-01', { new: [5.8, 3], old: [0.2, 3], mid: [3, 3] }],
  ['a project with nothing waiting has no row', '2026-12-21T12:00:00Z',
    { a: fill(6, i => ['todo', -50 + i, -60]), idle: [['done', -10, -20]], empty: [] },
    'due', '2026-11-01', { a: [3, 6], idle: [null, 0], empty: [null, 0] }],
  ['the same middle keeps the order given', '2026-12-21T12:00:00Z',
    { z: fill(3, () => ['todo', -40, -50]), y: fill(3, () => ['todo', -40, -50]) },
    'due', '2026-11-01', { z: [0.2, 3], y: [5.8, 3] }],
  ['one ancient task does not stretch the axis', '2026-12-21T12:00:00Z',
    { a: [...fill(6, i => ['todo', -50 + i, -60]), ['todo', -2900, -2910]] },
    'due', '2025-06-01', { a: [3, 7] }],
  ['eighteen months back from a day the month lacks', '2026-08-31T12:00:00Z',
    { a: [...fill(6, i => ['todo', -50 + i, -60]), ['todo', -2900, -2910]] },
    'due', '2025-03-01', { a: [3, 7] }],
  ['nothing at all', '2026-12-21T12:00:00Z', {}, 'added', '2026-09-01', {}],
  ['only days old, the axis is still four weeks and more', '2026-12-21T12:00:00Z',
    { a: [['todo', null, -3], ['todo', null, -2]] },
    'added', '2026-11-01', { a: [3, 2] }],
]
const DAY = 864e5
const built = (now, spec) => {
  const at = new Date(now), day = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())
  const iso = days => (days == null ? null : new Date(day + days * DAY).toISOString())
  return Object.entries(spec).map(([id, tasks]) => ({
    id, name: id, tasks: tasks.map(([status, due, made]) => ({ status, due_date: iso(due), created_at: iso(made) })),
  }))
}

describe('where a mountain stands, the table the server shares', () => {
  it.each(CASES)('%s', (_name, now, spec, basis, start, rows) => {
    const land = planLand(built(now, spec), new Date(now))
    expect(land.basis).toBe(basis)
    expect(new Date(land.start).toISOString().slice(0, 10)).toBe(start)
    expect(Object.fromEntries(Object.keys(spec).map(id => {
      const row = land.rows.find(r => r.id === id)
      return [id, row ? [Number(row.z.toFixed(3)), row.xs.length] : [null, 0]]
    }))).toEqual(rows)
  })
})

describe('landFrom', () => {
  // What the server sends for a project: its row, and the moments its open work is
  // anchored to, the ones still to come included.
  const sent = (land, projects, basis) => projects.map(p => ({
    id: p.id, name: p.name, z: land.rows.find(r => r.id === p.id)?.z ?? null,
    anchors: p.tasks.filter(t => t.status !== 'done' && t.status !== 'failed')
      .map(t => Date.parse(basis === 'due' ? t.due_date : t.created_at)).filter(Number.isFinite),
  }))

  it.each(CASES)('draws any part of the range where the whole range has it: %s', (_name, now, spec) => {
    const at = new Date(now), projects = built(now, spec), whole = planLand(projects, at)
    for (const only of projects) {
      const part = landFrom({ basis: whole.basis, start: whole.start }, sent(whole, [only], whole.basis), at)
      expect(part.rows).toEqual(whole.rows.filter(r => r.id === only.id))
      expect(part.months).toEqual(whole.months)
    }
    expect(landFrom({ basis: whole.basis, start: whole.start }, sent(whole, projects, whole.basis), at).rows).toEqual(whole.rows)
  })

  it('finishes the sum with the reader\'s own today', () => {
    const now = new Date('2026-12-21T12:00:00Z'), later = new Date('2026-12-24T12:00:00Z')
    const start = Date.UTC(2026, 10, 1), due = Date.UTC(2026, 11, 23)
    const placed = [{ id: 'a', name: 'A', z: 3, anchors: [Date.UTC(2026, 11, 1), due] }]
    // Not due yet for one reader, late for the one who opens the link three days on.
    expect(landFrom({ basis: 'due', start }, placed, now).rows[0].xs).toHaveLength(1)
    const land = landFrom({ basis: 'due', start }, placed, later)
    expect(land.rows[0].xs).toHaveLength(2)
    expect(land.x(land.end)).toBe(AXIS)
  })

  it('is flat ground, and does not throw, with nothing placed', () => {
    const now = new Date('2026-12-21T12:00:00Z')
    expect(landFrom(undefined, undefined, now).rows).toEqual([])
    expect(landFrom({ basis: 'due', start: Date.UTC(2026, 10, 1) }, [{ id: 'a', name: 'A', z: null, anchors: [] }], now).rows).toEqual([])
    // A payload from before the server placed anything still has an axis to stand on.
    expect(landFrom(undefined, [], now).months.length).toBeGreaterThan(0)
  })
})

it('keeps the whole time axis inside the window', () => {
  const box = { w: 1680, h: 992, foot: 740, inset: 200, small: false, project: false, hero: 992 }
  const c = camera(stand([6, 1, 3], { wide: true }), box)
  const [a] = project(c, 0, 0, 7.5), [b] = project(c, AXIS, 0, 7.5)
  expect(a).toBeGreaterThan(200)
  expect(b).toBeLessThan(1680)
})
