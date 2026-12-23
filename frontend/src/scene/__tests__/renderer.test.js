import { describe, expect, it } from 'vitest'
import { GRID } from '../terrain'
import { STEP, cutSlices } from '../renderer'

const { W, H, X0, Z0, C } = GRID

/** A baked ground with one round hill of the given height, lit everywhere. */
function ground(height, at = [6, 3], spread = 0.4) {
  const g = new Float32Array(W * H * 4), slope = new Float32Array(W * H * 4)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const dx = (X0 + i * C - at[0]) / spread, dz = (Z0 + j * C - at[1]) / spread, k = 4 * (j * W + i)
    g[k] = g[k + 1] = height * Math.exp(-(dx * dx + dz * dz) / 2)
    g[k + 2] = 1
  }
  return [g, slope]
}

describe('cutSlices', () => {
  it('draws nothing on a plain', () => {
    expect(cutSlices(...ground(0))).toEqual([])
  })

  it('leaves a ripple in the plain alone', () => {
    expect(cutSlices(...ground(0.08))).toEqual([])
  })

  it('cuts a hill into rows a fixed distance apart, each spanning the hill', () => {
    const slices = cutSlices(...ground(1.2))
    expect(slices.length).toBeGreaterThan(10)
    for (let n = 1; n < slices.length; n++) expect(slices[n].j - slices[n - 1].j).toBe(STEP)
    const mid = slices.reduce((a, b) => (Math.abs(b.z - 3) < Math.abs(a.z - 3) ? b : a))
    expect(mid.runs).toHaveLength(1)
    const run = mid.runs[0], peak = X0 + (run.a + run.top) * C
    expect(Math.abs(peak - 6)).toBeLessThan(C * 1.5)
    expect(run.h[run.top]).toBeGreaterThan(1.1)
    // The line fades out where the land meets the plain, so it has no hard end.
    expect(run.base[0]).toBeLessThan(0.05)
    expect(run.base[run.top]).toBeGreaterThan(0.3)
    expect(Math.max(...run.base)).toBeLessThanOrEqual(0.8)
  })

  it('is the same every time for the same ground', () => {
    const a = cutSlices(...ground(1)), b = cutSlices(...ground(1))
    expect(a.map(s => [s.j, s.runs.map(r => [r.a, r.n])])).toEqual(b.map(s => [s.j, s.runs.map(r => [r.a, r.n])]))
  })

  it('keeps two hills on one row as two runs', () => {
    const [g, slope] = ground(1, [3, 3], 0.3), [g2] = ground(1, [9, 3], 0.3)
    for (let k = 0; k < g.length; k += 4) g[k] = g[k + 1] = g[k] + g2[k]
    const mid = cutSlices(g, slope).reduce((a, b) => (Math.abs(b.z - 3) < Math.abs(a.z - 3) ? b : a))
    expect(mid.runs).toHaveLength(2)
  })
})
