import { describe, expect, it } from 'vitest'
import { dateOf, wholeDate } from '../words'

describe('wholeDate', () => {
  const day = Date.UTC(2027, 1, 5)

  it('reads as the date does, with nowhere to break', () => {
    expect(wholeDate(day, 'en')).toBe('Feb\u00a05')
    expect(wholeDate(day, 'zh-TW')).toBe('2\u2060月\u20605\u2060日')
    expect(wholeDate(day, 'zh-TW').replaceAll('\u2060', '')).toBe(dateOf(day, 'zh-TW'))
  })
})
