import { afterEach, describe, expect, it, vi } from 'vitest'
import { GRID } from '../terrain'
import { AXIS_Z, camera, project, stand } from '../camera'
import { STEP, createRenderer, cutSlices, plainStep } from '../renderer'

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
  it('finds no mountain on a plain', () => {
    const slices = cutSlices(...ground(0))
    expect(slices.length).toBeGreaterThan(100)
    expect(slices.every(s => !s.runs.length)).toBe(true)
  })

  it('leaves a ripple in the plain alone', () => {
    expect(cutSlices(...ground(0.08)).every(s => !s.runs.length)).toBe(true)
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

const BOX = { w: 1440, h: 640, foot: 640, inset: 43, small: false, project: false }
const PHONE = { w: 390, h: 473, foot: 459, inset: 43, small: true, project: false }
const straight = box => camera(stand([6, 1, 3], { small: box.small, wide: true }), box)

describe('plainStep', () => {
  it('leaves lines apart enough to stay lines, at any size', () => {
    for (const box of [BOX, PHONE, { ...BOX, w: 2560, h: 1000, foot: 1000 }, { ...BOX, w: 1024, h: 300, foot: 300 }]) {
      const c = straight(box), every = plainStep(c, AXIS_Z), apart = every * STEP * GRID.C
      const near = project(c, 6, 0, AXIS_Z)[1] - project(c, 6, 0, AXIS_Z - 4)[1]
      expect(near / (4 / apart)).toBeGreaterThanOrEqual(4)
    }
  })

  it('has fewer lines on a phone than on a desk', () => {
    expect(plainStep(straight(PHONE), AXIS_Z)).toBeGreaterThan(plainStep(straight(BOX), AXIS_Z))
  })
})

describe('the plain', () => {
  afterEach(() => vi.restoreAllMocks())

  /** Draws a ground and gives back every straight piece of line laid on the plain. */
  function plainLines(land, plain, box = BOX) {
    const laid = []
    let path = [], at = null
    const g = {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createPattern: () => 'sky',
      createLinearGradient: (x0, y0, x1) => ({ sheet: true, x0, x1, addColorStop: () => {} }),
      beginPath: () => { path = [] },
      moveTo: (x, y) => { at = [x, y] },
      lineTo: (x, y) => { path.push([at, [x, y]]); at = [x, y] },
      stroke: () => { if (g.strokeStyle?.sheet) laid.push({ pieces: path, alpha: g.globalAlpha, sheet: g.strokeStyle }) },
    }
    for (const f of ['putImageData', 'drawImage', 'setTransform', 'closePath', 'fill', 'fillRect']) g[f] = () => {}
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g)
    const canvas = document.createElement('canvas')
    canvas.width = box.w
    canvas.height = box.h
    const r = createRenderer(canvas), c = straight(box)
    r.setGround(land)
    r.draw({ camera: c, plain: plain && { from: -1.6, to: 13.6, far: -1.5, near: AXIS_Z, every: 2, left: 43, ...plain } })
    return { laid: laid.filter(l => l.pieces.length), c }
  }

  it('is not drawn on a page that did not ask for it', () => {
    expect(plainLines(ground(1), null).laid).toHaveLength(0)
  })

  it('is one faint level line a row, fading into the distance', () => {
    const { laid } = plainLines(ground(0), {})
    expect(laid.length).toBeGreaterThan(20)
    for (const l of laid) {
      expect(l.pieces).toHaveLength(1)
      const [[a, b]] = l.pieces
      expect(a[1]).toBe(b[1])
      // On a whole row of pixels, so that every line is as heavy as the next.
      expect(a[1] % 1).toBe(0.5)
      expect(l.alpha).toBeLessThanOrEqual(0.08)
    }
    expect(laid[0].alpha).toBeLessThan(laid.at(-1).alpha)
  })

  it('leaves room behind the time axis, and starts clear of the menu', () => {
    const { laid, c } = plainLines(ground(0), { left: 200 })
    const axis = project(c, 6, 0, AXIS_Z)[1]
    expect(axis - Math.max(...laid.map(l => l.pieces[0][0][1]))).toBeGreaterThan(3)
    expect(Math.min(...laid.map(l => l.sheet.x0))).toBeGreaterThanOrEqual(200)
  })

  it('gives way to a mountain, and meets its foot', () => {
    const { laid, c } = plainLines(ground(1.2), {})
    // The row through the summit: a piece on each side, none under the hill.
    const row = laid.filter(l => l.pieces.some(([a, b]) => Math.abs(b[0] - a[0]) > 100))
      .find(l => Math.abs(l.pieces[0][0][1] - project(c, 6, 0.027, 3)[1]) < 4)
    expect(row.pieces).toHaveLength(2)
    const [left, right] = row.pieces
    expect(left[1][0]).toBeLessThan(project(c, 5.2, 0, 3)[0])
    expect(right[0][0]).toBeGreaterThan(project(c, 6.8, 0, 3)[0])
  })
})
