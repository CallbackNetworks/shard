import { describe, expect, it } from 'vitest'
import { clearLayers, softLayers, softLine } from '../softLine'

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
  // On its own the lower one would bulge above the upper between the two points in the middle.
  const top = across([40, 40, 15, 0]), low = across([55, 42, 17, 17])

  it('leaves the top line as it is, and every line on its values', () => {
    const [first, second] = softLayers([top, low], 90)
    expect(first).toBe(softLine(top))
    expect(numbers(second).map(p => p.slice(-2))).toEqual(low)
  })

  it('never lets a line cross the one above it', () => {
    const over = (a, b) => numbers(a).some((p, i) => p.some((n, k) => k % 2 && n > numbers(b)[i][k] + 0.11))
    const [first, second] = softLayers([top, low], 90)
    expect(over(first, softLine(low))).toBe(true)
    expect(over(first, second)).toBe(false)
  })

  it('draws nothing along the floor, nor along the line above', () => {
    const [first, second] = softLayers([across([9, 9, 5, 9, 9]), across([9, 9, 7, 9, 9])], 9)
    expect([first, second].map(path => numbers(path)[0])).toEqual([[10, 9], [10, 9]])
    expect([first, second].map(path => path.split('C').length)).toEqual([3, 3])
    expect(softLayers([across([5, 2, 5]), across([5, 2, 5])], 9)[1]).toBe('')
    // Two hills with rest between them are two strokes.
    expect(softLayers([across([5, 9, 9, 5])], 9)[0].match(/M/g)).toHaveLength(2)
  })
})

describe('clearLayers', () => {
  const across = ys => ys.map((y, i) => [i * 10, y]), ys = lines => lines.map(line => line.map(p => p[1]))

  it('keeps what has room, and puts a line without it on the one drawn above', () => {
    const lines = [across([0, 0, 0]), across([2, 1, 1]), across([4, 1.5, 3])]
    expect(ys(clearLayers(lines, 9, 2))).toEqual([[0, 0, 0], [2, 0, 0], [4, 0, 3]])
  })

  it('leaves no line right over the floor, and never moves the top one', () => {
    expect(ys(clearLayers([across([8, 5, 0]), across([8.5, 8, 7])], 9, 2))).toEqual([[8, 5, 0], [8, 5, 7]])
  })
})
