import { describe, expect, it } from 'vitest'

import { changeDays, cutTo, daysFor, goOn } from '../shareChanges'

const event = (day, kind, id) => ({ day: `2026-06-0${day}`, kind, id, title: id, project_id: 'p' })
const date = d => new Date(d.day * 86400000).getUTCDate()
const many = (day, n, kind = 'created') => Array.from({ length: n }, (_, i) => event(day, kind, `${day}-${i}`))
const told = days => days.map(d => [date(d), ...d.groups.map(g => `${g.kind} ${g.items.map(e => e.id).join('+')}`)])

describe('changeDays', () => {
  it('lays the news out by the day the server gives it, what came of the work first', () => {
    const events = [event(9, 'commented', 'c'), event(9, 'created', 'b'), event(9, 'failed', 'x'), event(9, 'done', 'a'), event(7, 'in_progress', 'a')]
    expect(told(changeDays({ events, cut: false }))).toEqual([
      [9, 'done a', 'failed x', 'created b', 'commented c'],
      [7, 'in_progress a'],
    ])
  })

  it('leaves out the day the list was cut in, where the days after it fill a screen', () => {
    const events = [...many(9, 6, 'done'), ...many(8, 6), ...many(7, 3)]
    expect(changeDays({ events, cut: true, split: true }).map(date)).toEqual([9, 8])
    expect(changeDays({ events, cut: true, split: false })).toHaveLength(3)
  })

  it('keeps that day, marked, where there is little else to read', () => {
    expect(changeDays({ events: [...many(9, 1), ...many(8, 79)], cut: true, split: true }).map(d => d.part)).toEqual([false, true])
    expect(changeDays({ events: many(9, 80), cut: true, split: true }).map(d => d.part)).toEqual([true])
  })

  it('has nothing to say of nothing', () => {
    expect(changeDays(undefined)).toEqual([])
    expect(changeDays({ events: [], cut: false })).toEqual([])
  })
})

describe('how much is shown', () => {
  it('shows one more rather than counting it', () => {
    expect(cutTo(many(9, 6))).toHaveLength(6)
    expect(cutTo(many(9, 7))).toHaveLength(5)
  })

  it('opens whole days, about a screen of them at a time', () => {
    const days = changeDays({ events: [9, 8, 7, 6, 5].flatMap(d => many(d, 4)) })
    expect([1, 2, 3].map(n => daysFor(days, n))).toEqual([3, 5, 5])
  })
})

describe('goOn', () => {
  it('goes on from the last day told, all of it, and leaves what is above as it was', () => {
    const got = { events: [...many(9, 2), ...many(8, 3), ...many(7, 4), ...many(5, 1)], cut: true, split: false }
    const longer = goOn({ events: [...many(8, 1), ...many(7, 2)], cut: true, split: true }, got)
    expect(longer.events.map(e => e.id)).toEqual(['8-0', '7-0', '7-1', '7-2', '7-3', '5-0'])
    expect([longer.cut, longer.split]).toEqual([true, false])
  })
})
