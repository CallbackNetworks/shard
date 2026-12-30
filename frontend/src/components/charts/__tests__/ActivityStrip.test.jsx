import { useCallback, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { readerDay } from '../../../utils/readerDay'
import ActivityStrip, { monthLabels, streak, stripWeeks } from '../ActivityStrip'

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
  const at = n => new Date((readerDay(Date.now()) - n) * 86400000).toISOString().slice(0, 10)
  const strip = () => screen.getByRole('slider')
  const said = () => strip().getAttribute('aria-valuetext').replaceAll('\u00a0', ' ')
  const dated = n => new Date(`${at(n)}T00:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })

  it('sums itself up in the line above it', () => {
    const { container } = render(<ActivityStrip data={[{ date: at(1), count: 4 }, { date: at(3), count: 3 }]} />)
    expect(said()).toBe('7 updates, 7 in the last 30 days.')
    expect(container.querySelector('p span').textContent.replaceAll('\u00a0', ' ')).toBe(said())
  })

  it('does not call one day a row of days', () => {
    const { unmount } = render(<ActivityStrip data={[{ date: at(0), count: 2 }]} />)
    expect(said()).not.toMatch(/in a row/)
    unmount()
    render(<ActivityStrip data={[{ date: at(0), count: 2 }, { date: at(1), count: 1 }]} />)
    expect(said()).toMatch(/2 days in a row/)
  })

  it('says the same numbers at every width', () => {
    // One busy day 40 weeks back, which a phone has no room to draw.
    const data = [{ date: at(280), count: 9 }, { date: at(3), count: 2 }]
    const { rerender } = render(<ActivityStrip data={data} width={380} />)
    const narrow = said()
    rerender(<ActivityStrip data={data} width={720} />)
    expect(said()).toBe(narrow)
    expect(narrow).toMatch(/^11 updates/)
  })

  it('reads a day at a time: up and down a day, left and right a week', () => {
    render(<ActivityStrip data={[{ date: at(0), count: 1 }, { date: at(1), count: 2 }, { date: at(8), count: 3 }]} />)
    fireEvent.keyDown(strip(), { key: 'ArrowLeft' })
    expect(said()).toBe(`${dated(0)}: 1 update.`)
    fireEvent.keyDown(strip(), { key: 'ArrowUp' })
    expect(said()).toBe(`${dated(1)}: 2 updates.`)
    fireEvent.keyDown(strip(), { key: 'ArrowLeft' })
    expect(said()).toBe(`${dated(8)}: 3 updates.`)
    fireEvent.keyDown(strip(), { key: 'Escape' })
    expect(said()).toMatch(/^6 updates/)
  })

  it('reads the day under a finger, and keeps it when the finger lifts', () => {
    render(<ActivityStrip data={[{ date: at(0), count: 5 }]} />)
    strip().getBoundingClientRect = () => ({ left: 0, top: 0, width: 700, height: 100 })
    fireEvent.pointerDown(strip(), { clientX: 699, clientY: 99, pointerType: 'touch' })
    fireEvent.pointerLeave(strip(), { pointerType: 'touch' })
    expect(said()).toBe(`${dated(0)}: 5 updates.`)
    fireEvent.pointerDown(document.body)
    expect(said()).toMatch(/^5 updates/)
  })

  it('stays on the day it reads when the width changes, and lets go of one no longer drawn', () => {
    const data = [{ date: at(8), count: 3 }], wide = <ActivityStrip data={data} width={720} />
    const { rerender } = render(wide)
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowUp']) fireEvent.keyDown(strip(), { key })
    expect(said()).toBe(`${dated(8)}: 3 updates.`)
    rerender(<ActivityStrip data={data} width={380} />)
    expect(said()).toBe(`${dated(8)}: 3 updates.`)
    rerender(wide)
    fireEvent.keyDown(strip(), { key: 'Home' })
    expect(said()).toMatch(/: 0 updates\.$/)
    rerender(<ActivityStrip data={data} width={380} />)
    expect(said()).toMatch(/^3 updates/)
  })

  describe('the way to a day in Activity', () => {
    const way = () => screen.queryByRole('button')
    const went = vi.fn()
    const show = (reach = async () => {}) => render(<ActivityStrip data={[{ date: at(0), count: 2 }, { date: at(1), count: 1 }]} reach={reach} onDay={went} />)
    const today = { clientX: 699, clientY: 0 }
    const point = (type, more = {}) => {
      strip().getBoundingClientRect = () => ({ left: 0, top: 0, width: 700, height: 700 })
      const row = (new Date(`${at(0)}T00:00:00Z`).getUTCDay() + 6) % 7
      fireEvent[type](strip(), { ...today, clientY: row * 100 + 50, pointerType: 'mouse', ...more })
    }

    it('is there once a day is pressed, and not while a mouse passes over it', async () => {
      show()
      point('pointerMove')
      expect(said()).toBe(`${dated(0)}: 2 updates.`)
      expect(way()).toBeNull()
      point('pointerDown')
      expect(strip().style.cursor).toBe('pointer')
      // On the way to it the mouse crosses other days and leaves the strip.
      point('pointerMove', { clientX: 300 })
      expect(strip().style.cursor).toBe('')
      fireEvent.pointerLeave(strip(), { pointerType: 'mouse' })
      expect(said()).toBe(`${dated(0)}: 2 updates.`)
      fireEvent.pointerDown(way())
      await act(async () => fireEvent.click(way()))
      expect(went).toHaveBeenCalledWith(readerDay(at(0)))
    })

    it('keeps the day while the keyboard goes on to it, and lets go beyond it', () => {
      show()
      strip().focus()
      point('pointerDown')
      fireEvent.blur(strip(), { relatedTarget: way() })
      expect(said()).toBe(`${dated(0)}: 2 updates.`)
      fireEvent.blur(way(), { relatedTarget: document.body })
      expect(said()).toMatch(/^3 updates/)
      expect(way()).toBeNull()
    })

    it('gives the keyboard back to the days on Escape', () => {
      show()
      point('pointerDown')
      way().focus()
      fireEvent.keyDown(way(), { key: 'Escape' })
      expect(document.activeElement).toBe(strip())
      expect(said()).toMatch(/^3 updates/)
    })

    it('is there for every day with updates, and not for one without', () => {
      show()
      point('pointerDown')
      fireEvent.keyDown(strip(), { key: 'ArrowUp' })
      expect(said()).toBe(`${dated(1)}: 1 update.`)
      expect(way()).toBeTruthy()
      fireEvent.keyDown(strip(), { key: 'ArrowUp' })
      expect(said()).toMatch(/: 0 updates\.$/)
      expect(way()).toBeNull()
    })

    it('goes once the day has been fetched, and not after the reader has gone on', async () => {
      went.mockClear()
      let come
      const reach = vi.fn(() => new Promise(yes => { come = yes }))
      show(reach)
      point('pointerDown')
      fireEvent.click(way())
      expect(reach).toHaveBeenCalledWith(readerDay(at(0)))
      expect(went).not.toHaveBeenCalled()
      await act(async () => come())
      expect(went).toHaveBeenCalledTimes(1)
      fireEvent.click(way())
      fireEvent.keyDown(strip(), { key: 'ArrowUp' })
      await act(async () => come())
      expect(went).toHaveBeenCalledTimes(1)
    })

    it('says so where the day could not be fetched, and only of that day', async () => {
      show(async () => { throw new Error('offline') })
      point('pointerDown')
      await act(async () => fireEvent.click(way()))
      expect(way().textContent).toBe('Not loaded. Try again')
      fireEvent.keyDown(strip(), { key: 'ArrowUp' })
      expect(way().textContent).toBe('See this day in Activity')
    })
  })

  it('reads the day a reader comes back from, with the way to it, until they go on', () => {
    const data = [{ date: at(0), count: 2 }, { date: at(9), count: 1 }]
    function Page() {
      const [back, setBack] = useState({ day: readerDay(at(9)), going: 'auto' })
      const cameBack = useCallback(() => setBack(null), [])
      return <ActivityStrip data={data} onDay={() => {}} back={back} onBack={cameBack} />
    }
    render(<Page />)
    expect(document.activeElement).toBe(strip())
    expect(said()).toBe(`${dated(9)}: 1 update.`)
    expect(screen.getByRole('button', { name: 'See this day in Activity' })).toBeTruthy()
    fireEvent.pointerLeave(strip(), { pointerType: 'mouse' })
    expect(said()).toBe(`${dated(9)}: 1 update.`)
    fireEvent.keyDown(strip(), { key: 'Escape' })
    expect(said()).toMatch(/^3 updates/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('draws a day tall enough for a finger on a phone', () => {
    const { container } = render(<ActivityStrip width={350} />)
    expect(Number(container.querySelector('rect[fill-opacity]').getAttribute('height'))).toBeGreaterThanOrEqual(15)
  })

  it('keeps a single update quiet, however little else there is', () => {
    const inks = count => [...render(<ActivityStrip data={[{ date: at(1), count }]} />).container.querySelectorAll('rect[fill-opacity]')].map(r => Number(r.getAttribute('fill-opacity')))
    expect(Math.max(...inks(1))).toBeLessThan(0.4)
    expect(Math.max(...inks(4))).toBe(1)
  })

  it('moves nothing by itself', () => {
    const today = new Date().toISOString().slice(0, 10)
    const { container } = render(<ActivityStrip data={[{ date: today, count: 4 }]} />)
    expect(container.querySelector('[class*="breathe"], animate, animateTransform')).toBeNull()
    expect(container.innerHTML).not.toMatch(/animation/)
  })
})

