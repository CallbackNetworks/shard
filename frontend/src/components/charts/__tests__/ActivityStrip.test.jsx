import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ActivityStrip, { monthLabels, streak, stripWeeks } from '../ActivityStrip'
import StatusFlow from '../StatusFlow'

const TODAY = new Date('2026-11-19T12:00:00Z')
const day = n => new Date(TODAY.getTime() - n * 86400000).toISOString().slice(0, 10)

describe('stripWeeks', () => {
  it('draws a whole year when the width allows small cells', () => {
    expect(stripWeeks(720, TODAY).weeks).toBeGreaterThanOrEqual(53)
  })

  it('shows fewer, recent weeks on a narrow screen instead of shrinking cells away', () => {
    const { weeks, end } = stripWeeks(380, TODAY)
    expect(weeks).toBeLessThan(40)
    expect(weeks).toBeGreaterThanOrEqual(13)
    expect(end.toISOString().slice(0, 10)).toBe('2026-11-19')
  })
})

describe('streak', () => {
  const counts = new Map([[day(0), 1], [day(1), 2], [day(2), 1], [day(4), 5]])
  it('counts consecutive active days back from today', () => {
    expect(streak(counts, new Date(`${day(0)}T00:00:00Z`))).toBe(3)
  })
  it('still counts when today is quiet so far', () => {
    expect(streak(new Map([[day(1), 1], [day(2), 1]]), new Date(`${day(0)}T00:00:00Z`))).toBe(2)
  })
})

describe('monthLabels', () => {
  // Mondays from 25 May 2026: one week of May, then June.
  const mondays = n => Array.from({ length: n }, (_, w) => new Date(Date.UTC(2026, 4, 25 + w * 7)))
  // A fixed pen, so the cases do not depend on a typeface: a CJK letter is 13 wide and any other 8.
  const pen = label => [...label].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2e7f ? 13 : 8), 0)
  const labels = (days, step, lang = 'en') => monthLabels(days, step, lang, pen)
  const names = (days, step, lang) => labels(days, step, lang).map(m => m.label)

  it('names each month over its first week', () => {
    expect(labels(mondays(14).slice(1), 40)).toEqual([{ w: 0, label: 'Jun' }, { w: 5, label: 'Jul' }, { w: 9, label: 'Aug' }])
  })

  it('does not name the month the strip opens part-way through', () => {
    expect(labels(mondays(14), 40)).toEqual([{ w: 1, label: 'Jun' }, { w: 6, label: 'Jul' }, { w: 10, label: 'Aug' }])
  })

  it('leaves out a month the next one would run into', () => {
    // One week of June between two months, at about 11px a week.
    const days = [new Date(Date.UTC(2026, 4, 4)), new Date(Date.UTC(2026, 5, 1)), ...Array.from({ length: 4 }, (_, w) => new Date(Date.UTC(2026, 6, 6 + w * 7)))]
    expect(names(days, 11.3)).toEqual(['Jul'])
    expect(names(days, 40)).toEqual(['May', 'Jun', 'Jul'])
  })

  it('names the last month ending with the strip when its week leaves no room', () => {
    // The last week drawn is the first of September.
    expect(labels(mondays(16), 11.3).at(-1)).toEqual({ w: 15, label: 'Sep', end: true })
    expect(labels(mondays(16), 40).at(-1)).toEqual({ w: 15, label: 'Sep' })
  })

  it('leaves the last month unnamed when its name would reach the one before', () => {
    // Four weeks of October and one of November: 10月 and 11月 need more than five weeks.
    const days = Array.from({ length: 9 }, (_, w) => new Date(Date.UTC(2026, 7, 31 + w * 7))).concat(new Date(Date.UTC(2026, 10, 2)))
    expect(names(days, 11.3, 'zh-TW')).toEqual(['9月', '10月'])
    expect(names(days, 11.3)).toEqual(['Sep', 'Oct', 'Nov'])
    // A week later there is room for both.
    expect(names(days.concat(new Date(Date.UTC(2026, 10, 9))), 11.3, 'zh-TW')).toEqual(['9月', '10月', '11月'])
  })
})

describe('ActivityStrip', () => {
  it('reads the total out', () => {
    render(<ActivityStrip data={[{ date: day(1), count: 4 }, { date: day(2), count: 3 }]} />)
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^7 updates/)
  })

  it('does not call one day a row of days', () => {
    const at = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    const label = data => render(<ActivityStrip data={data} />).container.querySelector('svg').getAttribute('aria-label')
    expect(label([{ date: at(0), count: 2 }])).not.toMatch(/in a row/)
    expect(label([{ date: at(0), count: 2 }, { date: at(1), count: 1 }])).toMatch(/2 days in a row/)
  })

  it('says the same numbers at every width', () => {
    const at = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    // One busy day 40 weeks back, which a phone has no room to draw.
    const data = [{ date: at(280), count: 9 }, { date: at(3), count: 2 }]
    const label = width => render(<ActivityStrip data={data} width={width} />).container.querySelector('svg').getAttribute('aria-label')
    expect(label(380)).toBe(label(720))
    expect(label(380)).toMatch(/^11 updates/)
  })

  it('moves nothing by itself', () => {
    const today = new Date().toISOString().slice(0, 10)
    const { container } = render(<ActivityStrip data={[{ date: today, count: 4 }]} />)
    expect(container.querySelector('[class*="breathe"], animate, animateTransform')).toBeNull()
    expect(container.innerHTML).not.toMatch(/animation/)
  })
})

describe('StatusFlow', () => {
  const trend = [
    { date: day(2), todo: 5, in_progress: 1, done: 2, failed: 0 },
    { date: day(1), todo: 4, in_progress: 2, done: 3, failed: 0 },
    { date: day(0), todo: 3, in_progress: 2, done: 5, failed: 1 },
  ]

  it('reads out each status as it stands now', () => {
    render(<StatusFlow data={trend} />)
    expect(screen.getByRole('img', { name: 'To do 3, In progress 2, Failed 1, Done 5' })).toBeTruthy()
  })

  it('draws nothing for a single day', () => {
    const { container } = render(<StatusFlow data={trend.slice(0, 1)} />)
    expect(container.firstChild).toBeNull()
  })
})
