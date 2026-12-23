import { describe, expect, it } from 'vitest'
import { WEEK, climbShape, groupGoals, landing, monthMarks, nextDate, openGoals, readGoal, spanOf, trackLabels } from '../goalOutlook'

const NOW = Date.parse('2026-12-22T10:00:00Z')
const DAY = 864e5
const goal = (id, state, extra = {}) => ({
  id, name: id, status: 'active', state, total: 10, done: 4, left: 6, recent: 4, weeks: 4,
  start: NOW - 70 * DAY, end: NOW + 30 * DAY, at: null, from: null, to: null, climb: [[NOW - 70 * DAY, 0], [NOW, 4]], projects: [], ...extra,
})

describe('readGoal', () => {
  it('turns the server\'s account into numbers the page can place', () => {
    const g = readGoal({
      id: 'g', title: 'Ship it', status: 'active', target_date: '2027-01-21T00:00:00Z', total_tasks: 10, done_tasks: 4,
      projects: [{ project_id: 'p1' }],
      outlook: { state: 'slip', started: '2026-10-13T10:00:00Z', left: 6, recent: 2, weeks: 4, rough: true, past_date: false,
        lands_at: '2027-03-16T10:00:00Z', lands_from: '2027-02-20T00:00:00Z', lands_to: '2027-05-01T00:00:00Z', move_to: '2027-05-07T00:00:00Z',
        climb: [{ t: '2026-10-13T10:00:00Z', done: 2 }, { t: '2026-12-22T10:00:00Z', done: 4 }] },
    })
    expect(g).toMatchObject({ name: 'Ship it', state: 'slip', total: 10, done: 4, left: 6, rough: true, projects: ['p1'] })
    expect(g.end).toBe(Date.parse('2027-01-21T00:00:00Z'))
    expect(g.climb).toEqual([[Date.parse('2026-10-13T10:00:00Z'), 2], [NOW, 4]])
  })

  it('reads a goal the log was never asked about as empty', () => {
    expect(readGoal({ id: 'g', title: 'x', status: 'active', created_at: '2026-12-01T00:00:00Z' })).toMatchObject({ state: 'empty', climb: [], total: 0 })
  })
})

describe('the running order', () => {
  const all = [
    goal('fine', 'course'), goal('nothing', 'empty'), goal('late', 'late', { end: NOW - 5 * DAY }),
    goal('stopped', 'still'), goal('slipping', 'slip', { end: NOW + 9 * DAY }), goal('closed', 'reached', { status: 'completed' }),
    goal('undated', 'nodate', { end: null }), goal('done', 'ready'), goal('unsure', 'close'),
  ]
  const open = openGoals(all)

  it('leaves out closed goals and puts what needs a look first', () => {
    expect(open.map(g => g.id)).toEqual(['late', 'stopped', 'slipping', 'unsure', 'done', 'fine', 'undated', 'nothing'])
  })

  it('groups them under three headings, and drops a heading with nothing under it', () => {
    expect(groupGoals(open).map(g => [g.key, g.goals.length])).toEqual([['needs', 5], ['course', 1], ['rest', 2]])
    expect(groupGoals([goal('fine', 'course')]).map(g => g.key)).toEqual(['course'])
  })

  it('counts on the landing view only the goals it draws', () => {
    const { drawn, miss, stopped } = landing([...open, goal('finished', 'ready', { left: 0 }), goal('bare', 'empty', { total: 0, left: 0 })])
    expect(drawn.map(g => g.id)).not.toContain('finished')
    expect(drawn.map(g => g.id)).not.toContain('bare')
    expect([miss, stopped]).toEqual([2, 1])
  })

  it('names the open goal whose date comes next, never one already past', () => {
    expect(nextDate(open, NOW).id).toBe('slipping')
    expect(nextDate([goal('late', 'late', { end: NOW - DAY })], NOW)).toBeNull()
  })
})

describe('climbShape', () => {
  const x = t => (t - (NOW - 70 * DAY)) / DAY * 4

  it('ends the solid line at today, at the height of what is done', () => {
    const q = climbShape(goal('g', 'course', { at: NOW + 20 * DAY, from: NOW + 15 * DAY, to: NOW + 28 * DAY }), x, 56, NOW)
    expect(q.line[q.line.length - 1]).toEqual([q.nx, q.ny])
    expect(q.ny).toBeLessThan(q.base)
    expect([q.tx, q.ty]).toEqual([x(NOW + 20 * DAY), q.top])
  })

  it('runs flat for a goal standing still, and stops before its date', () => {
    const q = climbShape(goal('g', 'still'), x, 56, NOW)
    expect(q.ty).toBe(q.ny)
    expect(q.tx).toBeLessThan(q.due)
    expect(climbShape(goal('g', 'still', { end: null }), x, 56, NOW).tx).toBe(x(NOW + 4 * WEEK))
  })

  it('draws nothing ahead of a goal with nothing left', () => {
    expect(climbShape(goal('g', 'ready', { left: 0, done: 10 }), x, 56, NOW).tx).toBeNull()
  })

  it('uses one mark when it lands on its date', () => {
    const at = NOW + 30 * DAY + DAY
    expect(climbShape(goal('g', 'close', { at, from: at - 5 * DAY, to: at + 5 * DAY }), x, 56, NOW).one).toBe(true)
  })
})

describe('trackLabels', () => {
  const width = 600, start = NOW - 70 * DAY
  const x = t => (t - start) / (120 * DAY) * (width - 14) + 7
  const text = { start: 'Oct 13', today: 'Today', due: 'due Jan 21', lands: 'lands around Jan 28' }
  const kinds = labels => Object.fromEntries(labels.map(l => [l.kind, l.y]))

  it('keeps the date and the landing above and the start and today below', () => {
    const g = goal('g', 'course', { end: NOW + 45 * DAY, at: NOW - 20 * DAY })
    expect(kinds(trackLabels(g, x, width, NOW, text))).toEqual({ start: 104, today: 104, due: 18, lands: 18 })
  })

  it('drops the landing below when it would touch the date, and today gives way to it', () => {
    const g = goal('g', 'slip', { end: NOW + 4 * DAY, at: NOW + 6 * DAY })
    const got = kinds(trackLabels(g, x, width, NOW, text))
    expect(got.due).toBe(18)
    expect(got.lands).toBe(104)
    expect(got.today).toBeUndefined()
  })

  it('never lets a word leave the chart', () => {
    const g = goal('g', 'slip', { end: NOW + 49 * DAY, at: NOW + 50 * DAY })
    for (const l of trackLabels(g, x, width, NOW, text)) {
      expect(l.x).toBeGreaterThanOrEqual(0)
      expect(l.x + l.text.length * 7.1).toBeLessThanOrEqual(width + 0.01)
    }
  })

  it('gives a wide character twice the room', () => {
    const g = goal('g', 'course', { end: NOW + 45 * DAY })
    const zh = trackLabels(g, x, width, NOW, { ...text, due: '期限 1月21日' }).find(l => l.kind === 'due')
    const en = trackLabels(g, x, width, NOW, { ...text, due: 'due Jan 21!' }).find(l => l.kind === 'due')
    expect(zh.x).toBeLessThan(en.x)
  })
})

describe('small things', () => {
  it('marks a handful of months and none crowding today', () => {
    const from = Date.parse('2026-08-10T00:00:00Z'), to = Date.parse('2027-05-01T00:00:00Z')
    const x = t => (t - from) / (to - from) * 1000
    const marks = monthMarks(from, to, x, 4, x(NOW))
    expect(marks.length).toBeLessThanOrEqual(4)
    for (const t of marks) expect(Math.abs(x(t) - x(NOW))).toBeGreaterThan(64)
  })

  it('says a length of time in days up to a fortnight and in weeks after', () => {
    expect(spanOf(12 * DAY)).toEqual({ unit: 'days', count: 12 })
    expect(spanOf(-36 * DAY)).toEqual({ unit: 'weeks', count: 5 })
    expect(spanOf(0)).toEqual({ unit: 'days', count: 1 })
  })
})
