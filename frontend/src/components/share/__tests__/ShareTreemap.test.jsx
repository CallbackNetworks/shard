import { describe, expect, it } from 'vitest'
import { treemapLayout } from '../ShareTreemap'

const task = (id, subtasks = 0) => ({ id, title: id, status: 'todo', subtasks: Array.from({ length: subtasks }, (_, i) => ({ id: `${id}.${i}` })) })

describe('treemapLayout', () => {
  it('sizes a project by its tasks and their subtasks, and keeps every cell inside its block', () => {
    const blocks = treemapLayout([
      { id: 'big', name: 'Big', tasks: [task('a', 5), task('b')] },
      { id: 'small', name: 'Small', tasks: [task('c')] },
    ], 960, 540)
    const [big, small] = blocks
    expect(big.p.id).toBe('big')
    expect(big.box.w * big.box.h).toBeGreaterThan(small.box.w * small.box.h * 3)
    for (const { box, cells } of blocks) {
      for (const c of cells) {
        expect(c.x).toBeGreaterThanOrEqual(box.x)
        expect(c.y).toBeGreaterThanOrEqual(box.y)
        expect(c.x + c.w).toBeLessThanOrEqual(box.x + box.w + 1e-6)
        expect(c.y + c.h).toBeLessThanOrEqual(box.y + box.h + 1e-6)
      }
    }
    // The task carrying five subtasks takes the room of six.
    const [a, b] = big.cells
    expect((a.w + 1.5) * (a.h + 1.5) / ((b.w + 1.5) * (b.h + 1.5))).toBeCloseTo(6, 0)
  })
})
