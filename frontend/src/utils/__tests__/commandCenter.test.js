import { describe, expect, it } from 'vitest'
import { completionsByDay, deriveCommandCenter, flattenProjectTasks, isOverdue, nextUpReason } from '../commandCenter'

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
    const result = deriveCommandCenter([], [], [], [], NOW)
    expect(result.metrics).toEqual({ open: 0, overdue: 0, failed: 0, dueSoon: 0, inProgress: 0, doneToday: 0 })
    expect(result.nextUp).toEqual([])
    expect(result.doneToday).toEqual([])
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
    ], [], [], [], NOW)
    expect(result.nextUp.map(t => t.id)).toEqual(['late-high', 'late-low', 'failed', 'soon', 'moving', 'high'])
    expect(result.nextUp.map(t => t.reason)).toEqual(['overdue', 'overdue', 'failed', 'dueSoon', 'inProgress', 'high'])
  })
})

describe('the numbers agree with each other (ADR-0173)', () => {
  const tasks = [
    { id: 'done-today', status: 'done', completed_at: '2026-06-27T09:00:00Z' },
    { id: 'done-old', status: 'done', completed_at: '2026-06-01T09:00:00Z' },
    { id: 'late', status: 'in_progress', due_date: '2026-06-20T00:00:00Z' },
    { id: 'soon', status: 'todo', due_date: '2026-06-30T00:00:00Z' },
    { id: 'failed', status: 'failed', due_date: '2026-06-20T00:00:00Z' },
    { id: 'open', status: 'todo' },
  ]

  it('counts done today from the tasks, and never falls back to older work', () => {
    const result = deriveCommandCenter([project(tasks)], [], [], [], NOW)
    expect(result.metrics.doneToday).toBe(1)
    expect(result.doneToday.map(t => t.id)).toEqual(['done-today'])

    const none = deriveCommandCenter([project([tasks[1]])], [], [], [], NOW)
    expect(none.metrics.doneToday).toBe(0)
    expect(none.doneToday).toEqual([])
  })

  it('keeps overdue and due-soon disjoint', () => {
    const result = deriveCommandCenter([project(tasks)], [], [], [], NOW)
    expect(result.metrics.overdue).toBe(1)
    expect(result.metrics.dueSoon).toBe(1)
    expect(result.metrics.failed).toBe(1)
    expect(result.metrics.inProgress).toBe(1)
    expect(result.metrics.open).toBe(3)
  })

  it('does not read activity text to decide what was completed', () => {
    const activity = [{ action: 'task.status_changed', detail: 'bulk: done', created_at: NOW.toISOString() }]
    const result = deriveCommandCenter([project([])], activity, [], [], NOW)
    expect(result.metrics.doneToday).toBe(0)
  })
})

describe('completionsByDay', () => {
  it('buckets completed tasks by their own completion date', () => {
    const series = completionsByDay([project([
      { status: 'done', completed_at: '2026-06-27T08:00:00Z' },
      { status: 'done', completed_at: '2026-06-25T08:00:00Z' },
      { status: 'done', completed_at: '2026-05-01T08:00:00Z' },
      { status: 'todo', completed_at: '2026-06-27T08:00:00Z' },
    ])], 7, NOW)
    expect(series).toHaveLength(7)
    expect(series[6]).toBe(1)
    expect(series[4]).toBe(1)
    expect(series.reduce((a, b) => a + b, 0)).toBe(2)
  })
})
