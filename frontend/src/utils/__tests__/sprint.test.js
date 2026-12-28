import { describe, expect, it } from 'vitest'

import { dateOf } from '../readerDay'
import { readSprint, sprintOrder } from '../sprint'

// By the reader's own clock, wherever the test runs.
const at = (day, hour = 12) => new Date(2026, 5, day, hour)
const iso = (day, hour) => at(day, hour).toISOString()
const sprint = (over = {}) => ({ start: '2026-06-01', end: '2026-06-11', total: 10, done: [], ...over })

describe('readSprint', () => {
  it('counts what was left at the end of each day up to today', () => {
    const s = readSprint(sprint({ done: [iso(1, 9), iso(3, 23), iso(3, 1)] }), at(4))
    expect(s.seen).toEqual([9, 9, 7, 7])
    expect([s.done, s.left, s.span, s.moved, s.begun]).toEqual([3, 7, 10, true, true])
  })

  it('says how far behind an even pace it is, and nothing when it keeps up', () => {
    // Halfway: five should be left.
    expect(readSprint(sprint({ done: [iso(2), iso(2)] }), at(6)).behind).toBe(3)
    expect(readSprint(sprint({ done: Array(6).fill(iso(2)) }), at(6)).behind).toBe(0)
  })

  it('changes days at the reader\'s midnight', () => {
    expect(readSprint(sprint(), at(11, 0)).left).toBe(0)
    expect(readSprint(sprint(), at(11, 23)).left).toBe(0)
    expect(readSprint(sprint(), at(12, 0)).left).toBe(-1)
  })

  it('goes on past its end with the work finished after it', () => {
    const s = readSprint(sprint({ total: 3, done: [iso(14)] }), at(15))
    expect([s.left, s.done, s.seen.length, s.seen.at(-1), s.span, s.behind]).toEqual([-4, 1, 15, 2, 14, 0])
  })

  it('has no pace without an end, and no days before it begins', () => {
    const open = readSprint(sprint({ end: null, start: iso(1, 23) }), at(3))
    expect([open.left, open.last, open.pace(0), open.seen.length]).toEqual([null, null, null, 3])
    const later = readSprint(sprint({ start: '2026-06-08' }), at(3))
    expect([later.begun, later.seen.length, later.behind]).toEqual([false, 0, 0])
  })

  it('has no line to draw where nothing moved', () => {
    expect(readSprint(sprint(), at(9)).moved).toBe(false)
  })
})

describe('sprintOrder', () => {
  it('puts the one that ends next first', () => {
    const now = at(6), read = over => readSprint(sprint(over), now)
    const soon = read({ end: '2026-06-08' }), later = read(), over = read({ end: '2026-06-04' }), open = read({ end: null }), next = read({ start: '2026-06-09' })
    expect([undefined, next, open, over, later, soon].sort(sprintOrder).filter(Boolean)).toEqual([soon, later, over, open, next])
  })
})

describe('dateOf', () => {
  it('names the year only where a day and a month could be another\'s', () => {
    const today = Math.floor(Date.now() / 86400000)
    expect(dateOf(today + 7, 'en')).not.toMatch(/\d{4}/)
    expect(dateOf(today - 400, 'en')).toMatch(/\d{4}/)
  })

  it('stays on one line', () => {
    expect(dateOf(Math.floor(Date.now() / 86400000) - 400, 'en')).not.toContain(' ')
  })
})
