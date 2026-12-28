import { describe, expect, it } from 'vitest'
import { WEEKS, agoSaid, projectWeeks, weekSpan } from '../projectWeeks'

const NOW = Date.parse('2026-12-27T09:00:00Z')
const at = n => new Date(NOW - n * 86400000).toISOString().slice(0, 10)
const project = (id, ...days) => ({ id, name: id, days: days.map(([ago, count]) => ({ date: at(ago), count })) })

describe('projectWeeks', () => {
  it('counts seven days ending today as the last week, and the seven before as the one before', () => {
    const { rows: [row] } = projectWeeks([project('a', [0, 1], [6, 2], [7, 4])], NOW)
    expect(row.weeks.slice(-2)).toEqual([4, 3])
    expect(row.weeks).toHaveLength(WEEKS)
    expect(row.ago).toBe(0)
  })

  it('builds a week up a day at a time, and knows how many of its days had any', () => {
    // The last week from its first day (six ago) to today: 2, nothing, 5, nothing, nothing, nothing, 1.
    const { rows: [row] } = projectWeeks([project('a', [6, 2], [4, 5], [0, 1], [9, 3])], NOW)
    expect(row.layers.map(layer => layer.at(-1))).toEqual([2, 7, 8, 8, 8, 8, 8])
    // One day's work is whole from the first layer on, so it is drawn with nothing inside it.
    expect(row.layers.map(layer => layer.at(-2))).toEqual([3, 3, 3, 3, 3, 3, 3])
    expect(row.layers.at(-1)).toEqual(row.weeks)
    expect(row.active.slice(-3)).toEqual([0, 1, 3])
  })

  it('covers only as many weeks as it is asked for', () => {
    const { rows } = projectWeeks([project('a', [0, 1], [20, 2], [30, 9]), project('older', [28, 5])], NOW, 4)
    expect(rows.map(r => [r.id, r.weeks])).toEqual([['a', [0, 2, 0, 1]]])
    expect(weekSpan(0, NOW, 4).map(d => d.toISOString().slice(0, 10))).toEqual(['2026-11-30', '2026-12-06'])
  })

  it('puts the one updated last first, and leaves out one with nothing in the window', () => {
    const { rows } = projectWeeks([project('old', [40, 9]), project('gone', [300, 5]), project('new', [2, 1]), project('empty')], NOW)
    expect(rows.map(r => r.id)).toEqual(['new', 'old'])
  })

  it('gives every row one scale', () => {
    expect(projectWeeks([project('a', [0, 2]), project('b', [9, 7])], NOW).most).toBe(7)
  })

  it('takes a day that has already begun where the server is for today', () => {
    expect(projectWeeks([project('a', [-1, 1])], NOW).rows[0]).toMatchObject({ ago: 0, total: 1 })
  })

  it('knows the first and the last day of a week', () => {
    expect(weekSpan(WEEKS - 1, NOW).map(d => d.toISOString().slice(0, 10))).toEqual(['2026-12-21', '2026-12-27'])
  })
})

describe('agoSaid', () => {
  it('says days up to a fortnight, then weeks, then months', () => {
    expect([0, 1, 13, 14, 59, 60, 95].map(n => agoSaid(n, 'en'))).toEqual(['today', 'yesterday', '13 days ago', '2 weeks ago', '8 weeks ago', '2 months ago', '3 months ago'])
    expect(agoSaid(0, 'zh-TW')).toBe('今天')
  })
})
