import { describe, expect, it } from 'vitest'
import { DAYS, dayHills, markOf, presence } from '../dayHills'

/** Ten weeks, a pixel a tenth of a day, with `counts` on the days given. */
const WIDTH = 700, mid = day => day * 10 + 5
const weeks = counts => Array.from({ length: 70 }, (_, d) => counts[d] ?? 0)
const drawn = (counts, most = 15) => dayHills(weeks(counts), most, WIDTH)
const top = hills => hills.lines[DAYS - 1]
const highest = line => line.indexOf(Math.max(...line))

describe('dayHills', () => {
  it('stands an update up on its own day, and leaves the ground where there is none', () => {
    const line = top(drawn({ 30: 1 }))
    expect(highest(line)).toBe(mid(30))
    expect(line[mid(10)]).toBe(0)
    expect(line[mid(50)]).toBe(0)
  })

  it('piles up what comes close together, higher than the same number spread out', () => {
    const close = Math.max(...top(drawn({ 30: 1, 31: 1, 32: 1 }))), apart = Math.max(...top(drawn({ 15: 1, 30: 1, 45: 1 })))
    expect(close).toBeGreaterThan(apart * 1.8)
  })

  it('is as high as a week of it brings where every day is alike, up to both ends', () => {
    const line = top(drawn(new Array(70).fill(2)))
    // 14 a week at 2px, and what the first update adds.
    for (const x of [0, 350, WIDTH]) expect(line[x]).toBeCloseTo(29.5, 1)
  })

  it('has a line a weekday, none crossing the one above it', () => {
    const { lines } = drawn({ 28: 2, 29: 1, 31: 4, 33: 1, 40: 3 })
    expect(lines).toHaveLength(DAYS)
    for (let x = 0; x <= WIDTH; x++) for (let i = 1; i < DAYS; i++) expect(lines[i][x]).toBeGreaterThanOrEqual(lines[i - 1][x])
    // Everything on one weekday is one hill with nothing inside it.
    const one = drawn({ 28: 5 }).lines
    expect(one.every(line => line[mid(28)] === one[0][mid(28)])).toBe(true)
  })

  it('gives a busy project more room, and the quiet one beside it no less than it can be seen by', () => {
    const busy = weeks(new Array(70).fill(20)), quiet = { 30: 1 }
    expect(dayHills(weeks({}), 15, WIDTH).height).toBe(20)
    expect(dayHills(busy, 140, WIDTH).height).toBe(62)
    expect(Math.max(...top(drawn(quiet, 140)))).toBeGreaterThan(1.5)
  })
})

describe('presence', () => {
  const flat = (...tall) => tall.map(h => new Float32Array(9).fill(h)), mid = room => room.map(r => r[4])

  it('keeps the highest, and drops a line that lies on one that is drawn', () => {
    expect(mid(presence(flat(5, 10, 10.02, 20)))).toEqual([1, 0, 1, 1].map(n => expect.closeTo(n, 2)))
  })

  it('keeps one line of many that lie together', () => {
    const [a, b, c, d] = mid(presence(flat(8, 8.04, 8.08, 20)))
    expect([a, b, c, d]).toEqual([0, 0, 1, 1].map(n => expect.closeTo(n, 2)))
  })

  it('has less on a steep side, and none on the ground', () => {
    const steep = [0, 3].map(up => Float32Array.from({ length: 9 }, (_, x) => 10 + up + x * 4))
    expect(presence(steep)[0][4]).toBeLessThan(0.1)
    expect(mid(presence(flat(10, 13)))[0]).toBe(1)
    expect(mid(presence(flat(0, 13)))[0]).toBe(0)
  })
})

describe('markOf', () => {
  const mark = (counts, at) => markOf(top(drawn(counts)), weeks(counts), at)

  it('stands on the highest top inside the week', () => {
    expect(mark({ 29: 1, 33: 3 }, 4)).toBe(mid(33))
  })

  it('stands on the busiest day where the week only leads up to the hill of the next', () => {
    expect(mark({ 33: 1, 34: 2, 35: 9, 36: 9 }, 4)).toBe(mid(34))
  })

  it('takes the higher of two days as busy', () => {
    expect(mark({ 33: 2, 34: 2, 35: 9, 36: 9 }, 4)).toBe(mid(34))
  })

  it('is nowhere in a week without an update', () => {
    expect(mark({ 35: 9 }, 4)).toBeNull()
  })
})
