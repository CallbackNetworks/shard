import { describe, expect, it } from 'vitest'
import { foldTasks, tally } from '../workUnits'

const NOW = new Date('2026-12-21T12:00:00Z')
const days = n => new Date(NOW.getTime() + n * 864e5).toISOString()
const SNAKE = { dueSoon: 'due_soon', inProgress: 'in_progress' }

// The same table as `CASES` in backend/tests/test_work_units.py. The rule has two copies
// (utils/workUnits.js and services/work_units.py); change both or one table fails.
// [name, parent, subtasks, reason, days from now its date is read off]
const CASES = [
  ['a task alone speaks for itself', { due: -3 }, [], 'overdue', -3],
  ['late itself, with late subtasks, counts its own days', { due: -3 }, [{ due: -9 }], 'overdue', -3],
  ['on time, with a late subtask, is late by the oldest', { due: 9 }, [{ due: -2 }, { due: -5 }], 'overdue', -5],
  ['a finished late subtask is not late', {}, [{ due: -5, status: 'done' }], null, null],
  ['a failed subtask makes it failed', {}, [{ status: 'failed' }], 'failed', null],
  ['late beats failed, never both', { due: -1 }, [{ status: 'failed' }], 'overdue', -1],
  ['a failed task is failed whatever is under it', { status: 'failed' }, [{ due: -5 }], 'failed', null],
  ['a finished task has nothing left to press', { status: 'done' }, [{ due: -5 }, { status: 'failed' }], null, null],
  ['a subtask due this week', {}, [{ due: 3 }, { due: 2 }], 'due_soon', 2],
  ['a subtask somebody has started', {}, [{ status: 'in_progress' }], 'in_progress', null],
  ['an urgent subtask', {}, [{ priority: 'high' }], 'high', null],
  ['nothing pressing anywhere', {}, [{}, { status: 'done' }], null, null],
]
const row = (spec, i, parent) => ({
  id: `t${i}`, title: `t${i}`, parent_id: parent, status: spec.status ?? 'todo', priority: spec.priority ?? 'medium',
  due_date: spec.due === undefined ? null : days(spec.due),
})

describe('a task stands for its subtasks (ADR-0183)', () => {
  it.each(CASES)('%s', (_name, parent, subs, reason, on) => {
    const units = foldTasks([row(parent, 0), ...subs.map((s, i) => row(s, i + 1, 't0'))], NOW)
    expect(units).toHaveLength(1)
    expect(units[0].reason === null ? null : SNAKE[units[0].reason] ?? units[0].reason).toBe(reason)
    expect(units[0].reasonDate).toBe(on === null ? null : days(on))
  })

  it('counts subtasks of subtasks on the top', () => {
    const [unit] = foldTasks([row({}, 0), row({}, 1, 't0'), row({ due: -4 }, 2, 't1')], NOW)
    expect(unit.subtasks).toEqual({ total: 2, open: 2, late: 1, failed: 0 })
    expect(tally([unit])).toEqual({ late: 1, failed: 0 })
  })

  it('lets a subtask whose parent is not here stand for itself', () => {
    expect(tally(foldTasks([row({ due: -4 }, 1, 'elsewhere')], NOW)).late).toBe(1)
  })

  it('is nobody’s only when nobody is on any of it', () => {
    const alone = foldTasks([row({}, 0), row({}, 1, 't0')], NOW)[0]
    const helped = foldTasks([row({}, 0), { ...row({}, 1, 't0'), assignee: 'Ann' }], NOW)[0]
    expect([alone.nobody, helped.nobody]).toEqual([true, false])
  })
})

describe('an open task that has sat for over a month (ADR-0184)', () => {
  const old = (made, extra = {}) => foldTasks([{ ...row({}, 0), created_at: made, ...extra }], NOW)[0].monthOld
  it('goes by its own age, and reads a time without a zone as UTC like the server wrote it', () => {
    // NOW less thirty days, a minute either side.
    expect([old('2026-11-21T11:59:00'), old('2026-11-21T12:01:00')]).toEqual([true, false])
    expect([old('2026-11-21T11:59:00Z'), old('2026-11-21T13:01:00+01:00')]).toEqual([true, false])
  })
  it('is never a closed one', () => {
    expect(old('2026-01-01T00:00:00Z', { status: 'done' })).toBe(false)
    expect(old('2026-01-01T00:00:00Z', { status: 'failed' })).toBe(false)
  })
})
