import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateOf, readerDay } from '../readerDay'

beforeEach(() => { vi.useFakeTimers().setSystemTime(new Date(2026, 11, 27, 9)) })
afterEach(() => { vi.useRealTimers() })

describe('readerDay', () => {
  it('takes a date as it is written and a moment by the clock of the reader', () => {
    const day = Date.UTC(2026, 10, 4) / 86400000
    expect(readerDay('2026-11-04')).toBe(day)
    expect(readerDay(new Date(2026, 10, 4, 0, 1).toISOString())).toBe(day)
    expect(readerDay(new Date(2026, 10, 4, 23, 59).getTime())).toBe(day)
  })
})

describe('dateOf', () => {
  it('says the year only where a day and a month could be another\'s, and never breaks', () => {
    expect(dateOf(readerDay('2026-11-04'), 'en')).toBe('Nov\u00a04')
    expect(dateOf(readerDay('2026-05-24'), 'en')).toBe('May\u00a024,\u00a02026')
    expect(dateOf(readerDay('2026-11-04'), 'zh-TW')).toBe('11月4日')
  })
})
