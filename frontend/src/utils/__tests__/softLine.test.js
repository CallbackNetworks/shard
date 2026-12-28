import { describe, expect, it } from 'vitest'
import { softLayers, softLine } from '../softLine'

const numbers = path => path.split(/[MLC]/).filter(Boolean).map(part => part.trim().split(' ').map(Number))

describe('softLine', () => {
  const points = [[0, 40], [10, 40], [20, 12], [30, 12], [40, 30], [50, 4]]

  it('passes through every value it was given', () => {
    const ends = numbers(softLine(points)).map(p => p.slice(-2))
    expect(ends).toEqual(points)
  })

  it('never leaves the span between two neighbours', () => {
    numbers(softLine(points)).slice(1).forEach((p, i) => {
      const lo = Math.min(points[i][1], points[i + 1][1]), hi = Math.max(points[i][1], points[i + 1][1])
      for (const y of [p[1], p[3]]) { expect(y).toBeGreaterThanOrEqual(lo); expect(y).toBeLessThanOrEqual(hi) }
    })
  })

  it('draws nothing, a point or a straight line when that is all there is', () => {
    expect([softLine([]), softLine([[1, 2]]), softLine([[0, 0], [5, 5]])]).toEqual(['', 'M1.0 2.0', 'M0.0 0.0L5.0 5.0'])
  })
})

describe('softLayers', () => {
  const across = ys => ys.map((y, i) => [i * 10, y])
  // They meet at the two points in the middle, and on its own the lower one would bulge above the upper on the way.
  const top = across([40, 40, 15, 0]), low = across([55, 40, 15, 15])

  it('leaves the top line as it is, and every line on its values', () => {
    const [first, second] = softLayers([top, low])
    expect(first).toBe(softLine(top))
    expect(numbers(second).map(p => p.slice(-2))).toEqual(low)
  })

  it('never lets a line cross the one above it', () => {
    const over = (a, b) => numbers(a).some((p, i) => p.some((n, k) => k % 2 && n > numbers(b)[i][k] + 0.11))
    const [first, second] = softLayers([top, low])
    expect(over(first, softLine(low))).toBe(true)
    expect(over(first, second)).toBe(false)
  })
})
