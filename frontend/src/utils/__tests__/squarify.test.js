import { describe, expect, it } from 'vitest'
import { squarify } from '../squarify'

describe('squarify', () => {
  it('fills the rectangle exactly, each cell in proportion to its value', () => {
    const items = [6, 6, 4, 3, 2, 2, 1].map((value, i) => ({ id: i, value }))
    const cells = squarify(items, { x: 0, y: 0, w: 600, h: 400 })
    expect(cells).toHaveLength(7)
    const area = cells.reduce((n, c) => n + c.w * c.h, 0)
    expect(area).toBeCloseTo(600 * 400, 3)
    for (const c of cells) expect(c.w * c.h).toBeCloseTo((c.item.value / 24) * 600 * 400, 3)
    for (const c of cells) {
      expect(c.x).toBeGreaterThanOrEqual(-1e-9)
      expect(c.y).toBeGreaterThanOrEqual(-1e-9)
      expect(c.x + c.w).toBeLessThanOrEqual(600 + 1e-6)
      expect(c.y + c.h).toBeLessThanOrEqual(400 + 1e-6)
    }
  })

  it('keeps cells near square, not slivers', () => {
    const cells = squarify(Array.from({ length: 12 }, (_, i) => ({ value: 1 + (i % 3) })), { x: 0, y: 0, w: 800, h: 500 })
    for (const c of cells) expect(Math.max(c.w / c.h, c.h / c.w)).toBeLessThan(3.5)
  })

  it('drops empty items and survives nothing to lay out', () => {
    expect(squarify([{ value: 0 }], { x: 0, y: 0, w: 10, h: 10 })).toEqual([])
    expect(squarify([{ value: 1 }, { value: 0 }], { x: 0, y: 0, w: 10, h: 10 })).toHaveLength(1)
  })
})
