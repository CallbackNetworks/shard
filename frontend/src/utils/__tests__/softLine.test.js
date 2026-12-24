import { describe, expect, it } from 'vitest'
import { softLine } from '../softLine'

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
