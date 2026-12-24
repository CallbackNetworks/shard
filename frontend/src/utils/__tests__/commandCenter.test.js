import { describe, expect, it } from 'vitest'
import { SLICES, deriveCommandCenter, flattenProjectTasks, nextUpReason, pickNextUp } from '../commandCenter'
import { isOverdue } from '../overdue'

const NOW = new Date('2026-06-27T12:00:00Z')

function project(tasks = []) {
  return {
    id: 'p1',
    name: 'Alpha',
    status: 'active',
    tasks,
  }
}

describe('commandCenter derivation', () => {
  it('handles empty inputs', () => {
    const result = deriveCommandCenter([], NOW)
    expect(result.metrics).toEqual({ open: 0, overdue: 0, failed: 0, dueSoon: 0, inProgress: 0 })
    expect(result.nextUp).toEqual([])
  })

  it('flattens project tasks with project metadata', () => {
    const tasks = flattenProjectTasks([project([{ id: 't1', title: 'Ship' }])])
    expect(tasks[0]).toMatchObject({ id: 't1', projectId: 'p1', projectName: 'Alpha' })
  })

  it('ignores invalid and missing due dates for overdue checks', () => {
    expect(isOverdue({ status: 'todo', due_date: 'not-a-date' }, NOW)).toBe(false)
    expect(isOverdue({ status: 'todo' }, NOW)).toBe(false)
  })
})

describe('next up (ADR-0173)', () => {
  it('gives each task exactly one reason, the most pressing one', () => {
    // Overdue, failed-ish and high all at once: overdue wins.
    expect(nextUpReason({ status: 'in_progress', priority: 'high', due_date: '2026-06-20T00:00:00Z' }, NOW)).toBe('overdue')
    expect(nextUpReason({ status: 'failed', priority: 'high' }, NOW)).toBe('failed')
    expect(nextUpReason({ status: 'todo', due_date: '2026-06-30T00:00:00Z' }, NOW)).toBe('dueSoon')
    expect(nextUpReason({ status: 'in_progress', priority: 'high' }, NOW)).toBe('inProgress')
    expect(nextUpReason({ status: 'todo', priority: 'high' }, NOW)).toBe('high')
  })

  it('leaves out work with nothing pressing about it, and finished work', () => {
    expect(nextUpReason({ status: 'todo', priority: 'medium' }, NOW)).toBe(null)
    expect(nextUpReason({ status: 'todo', due_date: '2026-08-30T00:00:00Z' }, NOW)).toBe(null)
    expect(nextUpReason({ status: 'done', priority: 'high' }, NOW)).toBe(null)
  })

  it('ranks by reason first, then priority', () => {
    const result = deriveCommandCenter([
      project([
        { id: 'high', title: 'High', status: 'todo', priority: 'high' },
        { id: 'moving', title: 'Moving', status: 'in_progress' },
        { id: 'soon', title: 'Soon', status: 'todo', due_date: '2026-06-29T00:00:00Z' },
        { id: 'failed', title: 'Failed', status: 'failed' },
        { id: 'late-low', title: 'Late low', status: 'todo', priority: 'low', due_date: '2026-06-01T00:00:00Z' },
        { id: 'late-high', title: 'Late high', status: 'todo', priority: 'high', due_date: '2026-06-20T00:00:00Z' },
        { id: 'quiet', title: 'Quiet', status: 'todo' },
      ]),
    ], NOW)
    expect(result.nextUp.map(t => t.id)).toEqual(['late-high', 'late-low', 'failed', 'soon', 'moving', 'high'])
    expect(result.nextUp.map(t => t.reason)).toEqual(['overdue', 'overdue', 'failed', 'dueSoon', 'inProgress', 'high'])
  })
})

describe('the numbers agree with each other (ADR-0173)', () => {
  const tasks = [
    { id: 'done', title: 'done', status: 'done' },
    { id: 'late', title: 'late', status: 'in_progress', due_date: '2026-06-20T00:00:00Z' },
    { id: 'soon', title: 'soon', status: 'todo', due_date: '2026-06-30T00:00:00Z' },
    { id: 'failed', title: 'failed', status: 'failed', due_date: '2026-06-20T00:00:00Z' },
    { id: 'open', title: 'open', status: 'todo', assignee: 'Ann' },
    { id: 'step', title: 'step', status: 'todo', parent_id: 'late', due_date: '2026-06-19T00:00:00Z' },
  ]
  const result = deriveCommandCenter([project(tasks)], NOW)

  it('keeps late, failed and due soon apart, and counts a subtask on its parent', () => {
    expect(result.metrics).toEqual({ open: 3, overdue: 1, failed: 1, dueSoon: 1, inProgress: 1 })
  })

  it('makes each list with the predicate its number was made with', () => {
    const count = key => result.units.filter(SLICES[key]).length
    expect([count('overdue'), count('failed'), count('due_week'), count('in_progress')])
      .toEqual([result.metrics.overdue, result.metrics.failed, result.metrics.dueSoon, result.metrics.inProgress])
    expect(count('next_up')).toBe(result.nextUp.length)
    expect(count('open')).toBe(result.metrics.open)
    expect([count('nobody'), count('all')]).toEqual([2, 5])
    expect(count('month_old')).toBe(0)
  })
})

describe('pickNextUp (ADR-0174)', () => {
  const row = (id, reason) => ({ id, reason })

  it('gives every reason with work a place before filling up', () => {
    const ranked = [
      ...Array.from({ length: 20 }, (_, i) => row(`late${i}`, 'overdue')),
      row('f1', 'failed'), row('f2', 'failed'), row('f3', 'failed'),
      row('s1', 'dueSoon'),
      row('m1', 'inProgress'),
    ]
    const picked = pickNextUp(ranked, 7).map(t => t.id)
    expect(picked).toEqual(['late0', 'late1', 'late2', 'f1', 'f2', 's1', 'm1'])
  })

  it('hands unused slots back in rank order', () => {
    const ranked = Array.from({ length: 10 }, (_, i) => row(`late${i}`, 'overdue'))
    expect(pickNextUp(ranked, 7)).toHaveLength(7)
  })

  it('puts the most recently late first', () => {
    const result = deriveCommandCenter([project([
      { id: 'ancient', title: 'A', status: 'todo', due_date: '2026-01-01T00:00:00Z' },
      { id: 'recent', title: 'B', status: 'todo', due_date: '2026-06-25T00:00:00Z' },
    ])], NOW)
    expect(result.nextUp.map(t => t.id)).toEqual(['recent', 'ancient'])
  })
})

// The same cases as REASON_CASES in backend/tests/test_agent_experience.py (ADR-0175).
// The rule has a server copy that `/api/v1/next-up` serves to agents; the two are kept
// in step by these mirrored tables, so change both or one of them fails. The server
// spells the reasons in snake_case (`due_soon`, `in_progress`).
describe('nextUpReason agrees with the server (ADR-0175)', () => {
  const REF = new Date('2026-12-21T12:00:00Z')
  const days = n => new Date(REF.getTime() + n * 86400000).toISOString()
  const SNAKE = { dueSoon: 'due_soon', inProgress: 'in_progress' }
  const CASES = [
    ['done is never next', { status: 'done', due: -3, priority: 'high' }, null],
    ['late and open is overdue', { status: 'todo', due: -1 }, 'overdue'],
    ['late and failed is failed, not overdue', { status: 'failed', due: -1 }, 'failed'],
    ['failed with no date', { status: 'failed' }, 'failed'],
    ['due in three days', { status: 'todo', due: 3 }, 'due_soon'],
    ['due in ten days is not this week', { status: 'todo', due: 10, priority: 'low' }, null],
    ['in progress, no date', { status: 'in_progress' }, 'in_progress'],
    ['in progress and due this week is due this week', { status: 'in_progress', due: 2 }, 'due_soon'],
    ['high priority alone', { status: 'todo', priority: 'high' }, 'high'],
    ['medium priority, nothing else', { status: 'todo', priority: 'medium' }, null],
  ]
  it.each(CASES)('%s', (_name, spec, expected) => {
    const task = {
      status: spec.status,
      priority: spec.priority ?? 'medium',
      due_date: spec.due === undefined ? null : days(spec.due),
    }
    const got = nextUpReason(task, REF)
    expect(got === null ? null : (SNAKE[got] ?? got)).toBe(expected)
  })
})

describe('a task in two active projects is counted once (ADR-0175)', () => {
  it('files work under the project that holds it, before one that only reaches it', () => {
    const inner = { id: 't1', status: 'failed' }, below = { id: 't2', status: 'todo' }
    const flat = flattenProjectTasks([
      { id: 'outer', name: 'Outer', tasks: [], nested_tasks: [inner, below] },
      { id: 'inner', name: 'Inner', tasks: [inner] },
    ])
    expect(flat.map(t => [t.id, t.projectId, t.nested])).toEqual([['t1', 'inner', false], ['t2', 'outer', true]])
  })

  it('flattenProjectTasks keeps the first occurrence', () => {
    const shared = { id: 't1', status: 'failed' }
    const flat = flattenProjectTasks([
      { id: 'a', name: 'A', tasks: [shared] },
      { id: 'b', name: 'B', tasks: [shared] },
    ])
    expect(flat.map(t => t.projectId)).toEqual(['a'])
  })
})
