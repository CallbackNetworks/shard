import { describe, expect, it } from 'vitest'
import { ageMarks, ageOf, ageStops, csvOf, hasPile, hoursOf, minuteScale, monthStarts, projectRows, spread, tableOf } from '../workHistory'

const row = (name, came, finished, open, extra = {}) => ({
  id: name, name, open, finished, past_month: 0, inside: [], recent: { came_in: came, finished, failed: 0 }, ...extra,
})

describe('ages and hours in words', () => {
  it('counts days to a fortnight, weeks to two months, then months', () => {
    expect([0.2, 1, 13.4, 14, 59, 60, 182].map(d => { const { unit, count } = ageOf(d); return `${count} ${unit}` }))
      .toEqual(['1 days', '1 days', '13 days', '2 weeks', '8 weeks', '2 months', '6 months'])
  })
  it('says what is still going on in full days, weeks and months', () => {
    expect([0.2, 8.6, 18, 60, 88, 100].map(d => { const { unit, count } = ageOf(d, Math.floor); return `${count} ${unit}` }))
      .toEqual(['1 days', '8 days', '2 weeks', '2 months', '2 months', '3 months'])
  })
  it('reads a curve once for each age there is a word for', () => {
    const curve = [0, 0.3, 0.9, 6.8, 13.7, 15, 28.2, 30, 182].map((age, i) => ({ age, share: i / 10 }))
    expect(ageStops(curve).map(p => p.age)).toEqual([0.9, 6.8, 13.7, 28.2, 182])
  })
  it('splits minutes into hours and minutes', () => {
    expect([45, 60, 410].map(hoursOf)).toEqual([{ h: 0, m: 45 }, { h: 1, m: 0 }, { h: 6, m: 50 }])
  })
})

describe('the rows beside a chart', () => {
  const many = Array.from({ length: 9 }, (_, i) => row(`p${i}`, 9 - i, 0, 1))
  it('puts the one growing fastest first, and the oldest work first by age', () => {
    expect(projectRows([row('a', 1, 1, 9), row('b', 3, 0, 3)], 'pile').rows.map(r => r.name)).toEqual(['b', 'a'])
    expect(projectRows([row('a', 0, 5, 0), row('b', 0, 1, 2, { past_month: 2 })], 'time').rows.map(r => r.name)).toEqual(['b', 'a'])
  })
  it('counts a failed task as gone from the pile', () => {
    const lost = row('lost', 2, 0, 0, { recent: { came_in: 2, finished: 0, failed: 2 } })
    expect(projectRows([lost, row('slow', 1, 0, 1)], 'pile').rows.map(r => r.name)).toEqual(['slow', 'lost'])
  })
  it('adds the rest up, so the column comes to the total', () => {
    const { rows, rest } = projectRows(many, 'pile')
    expect([rows.length, rest.count]).toEqual([5, 4])
    expect(rows.reduce((n, r) => n + r.recent.came_in, 0) + rest.recent.came_in).toBe(45)
  })
  it('always shows the chosen one', () => {
    expect(projectRows(many, 'pile', 'p8').rows.map(r => r.id)).toContain('p8')
    expect(projectRows(many, 'pile', 'p8').rest.count).toBe(4)
  })
  it('counts a project inside another once in the rest', () => {
    const outer = many.at(-1), inner = row('inner', 0, 0, 1, { inside: [outer.id] })
    expect(projectRows([...many, inner], 'pile').rest.open).toBe(4)
    // Shown on its own row while the one around it is not, its work is already said.
    expect(projectRows([...many, inner], 'pile', 'inner').rest.open).toBe(4)
  })
})

describe('where things stand on the charts', () => {
  const x = age => Math.sqrt(age / 182) * 1060
  it('keeps the last mark that fits and drops what runs into it', () => {
    expect(ageMarks(182, x, 78)).toEqual([1, 7, 14, 30, 60, 90, 180])
    expect(ageMarks(182, a => x(a) / 3, 62)).toEqual([7, 30, 90, 180])
    expect(ageMarks(33, a => a * 20, 78)).toEqual([1, 7, 14, 30])
  })
  it('keeps a crowd countable and on the line', () => {
    const ticks = spread([181, 181.5, 182, 182], x, 1060)
    expect(new Set(ticks).size).toBe(4)
    expect(Math.max(...ticks)).toBeLessThanOrEqual(1060)
    ticks.slice(1).forEach((t, i) => expect(t - ticks[i]).toBeGreaterThanOrEqual(3))
  })
  it('marks the first of the month, thinned out when there is no room', () => {
    const from = new Date(2026, 5, 25), to = new Date(2026, 11, 24)
    expect(monthStarts(from, to).map(m => new Date(m).getMonth())).toEqual([6, 7, 8, 9, 10, 11])
    expect(monthStarts(from, to, 3)).toHaveLength(3)
  })
  it('scales the estimates so doubling is always as wide', () => {
    const { at, marks } = minuteScale([{ said: 60, took: 120 }])
    expect(at(120) - at(60)).toBeCloseTo(at(240) - at(120))
    expect(marks).toEqual([30, 60, 120, 240, 480])
  })
  it('has a line to draw once anything was open or moved', () => {
    const week = { came_in: 0, finished: 0, failed: 0, open: 0 }
    expect(hasPile({ open_before: 0, weeks: [week] })).toBe(false)
    expect(hasPile({ open_before: 0, weeks: [{ ...week, came_in: 1 }] })).toBe(true)
  })
})

describe('the file behind a chart', () => {
  it('quotes what needs it and never lets a title run as a formula', () => {
    expect(csvOf([['=1+1', 'a,b', 'say "hi"', 3, -2, null]])).toBe('\ufeff\'=1+1,"a,b","say ""hi""",3,-2,\r\n')
  })
  it('holds the numbers the picture is drawn from', () => {
    const report = {
      pile: { weeks: [{ to: new Date(2026, 11, 24, 9).toISOString(), came_in: 3, finished: 1, failed: 1, open: 7 }] },
      time: { curve: [{ age: 0, share: 0, open_past: 2 }, { age: 7.04, share: 0.5, open_past: 1 }] },
      guess: { rows: [{ title: 'T', project_name: 'P', said: 60, took: 90 }] },
    }
    expect(tableOf('pile', report, k => k)).toEqual([['week', 'cameIn', 'finished', 'failed', 'open'], ['2026-12-24', 3, 1, 1, 7]])
    expect(tableOf('time', report, k => k)[2]).toEqual([7, 50, 1])
    expect(tableOf('guess', report, k => k)[1]).toEqual(['T', 'P', 60, 90])
  })
})
