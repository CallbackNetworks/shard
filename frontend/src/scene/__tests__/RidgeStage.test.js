import { describe, expect, it } from 'vitest'
import { GRID } from '../terrain'
import { camera, project } from '../camera'
import { RidgeStage } from '../RidgeStage'

const { W, H, X0, Z0, C } = GRID

/**
 * A stage with its land up and nothing drawn: pointed hills of a given height at given places,
 * and names as wide as they are long.
 */
function stage(hills, { shown = hills[0].id, small = false, nameless = false } = {}) {
  const ground = new Float32Array(W * H * 4)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let y = 0
    for (const h of hills) y += h.top * Math.exp(-Math.hypot(X0 + i * C - h.x, Z0 + j * C - h.z) / 0.4)
    ground[4 * (j * W + i)] = y
  }
  const rows = hills.map(h => ({ id: h.id, name: h.name || h.id, xs: Array(h.n || 1).fill(h.x), z: h.z, peak: [h.x, h.top, h.z] }))
  const s = Object.create(RidgeStage.prototype)
  Object.assign(s, {
    ready: true, mode: 'range', wide: true, ground, land: { rows, months: [] }, shown: rows.find(r => r.id === shown),
    labels: { nameless, rows: Object.fromEntries(rows.map(r => [r.id, { name: r.name, count: 5, note: '5 open' }])) },
    box: small
      ? { w: 390, h: 473, small: true, project: false, inset: 43, foot: 459 }
      : { w: 1440, h: 900, small: false, project: false, inset: 43, foot: 640 },
    tag: Object.fromEntries(rows.map(r => {
      const b = document.createElement('button')
      Object.defineProperty(b, 'offsetWidth', { value: r.name.length * 11 + 17 })
      Object.defineProperty(b, 'offsetHeight', { value: 55 })
      return [r.id, b]
    })),
  })
  s.aim()
  s.at = (x, y, z) => project(camera(s.to, s.box), x, y, z)
  return s
}

const front = { id: 'front', x: 9, z: 5, top: 0.6 }
const behind = { id: 'behind', x: 9.2, z: 1.5, top: 1.4 }

describe('the lit name', () => {
  it('goes up over a higher mountain that stands behind it', () => {
    for (const small of [false, true]) {
      const s = stage([front, behind], { small })
      const foot = s.at(...s.shown.peak)[1] - s.nameGap() - s.liftTo
      expect(foot).toBeLessThan(s.at(9.2, 1.4, 1.5)[1])
    }
  })

  it('stays at its own summit when nothing higher is behind it', () => {
    expect(stage([behind, front], { shown: 'behind' }).liftTo).toBe(0)
  })

  it('stands over the lines of the plain too', () => {
    const s = stage([{ ...front, top: 0.3 }])
    expect(s.at(...s.shown.peak)[1] - s.nameGap() - s.liftTo).toBeLessThanOrEqual(s.at(9, 0, -0.7)[1])
  })

  it('is not moved where the page has said the name already', () => {
    expect(stage([front, behind], { nameless: true }).liftTo).toBe(0)
  })

  it('starts at its own height when the light moves to another mountain', () => {
    const s = stage([front, behind])
    s.kick = () => {}
    s.settle()
    const high = s.lift
    expect(high).toBeGreaterThan(20)
    s.select('behind')
    expect(s.liftFrom).toBe(0)
    expect(s.liftTo).toBe(0)
  })
})

describe('the other names', () => {
  it('go after their summit, or before it where the lit name is in the way', () => {
    const far = { id: 'far', x: 2.5, z: 1, top: 1.4 }, beside = { id: 'beside', x: 7.2, z: 1.5, top: 1.4 }
    const s = stage([{ ...front, name: 'A name as long as they come' }, behind, beside, far])
    expect(s.open.far).toBe('after')
    expect(s.open.beside).toBe('before')
  })
})

describe('the plain', () => {
  it('has the same lines whichever mountain is lit', () => {
    const s = stage([front, behind, { id: 'far', x: 1, z: 2, top: 1 }])
    s.kick = () => {}
    s.settle()
    const { every } = s
    for (const id of ['behind', 'far', 'front']) {
      s.select(id, { wide: false })
      expect(s.every).toBe(every)
    }
  })
})

describe('the height of the words under the picture', () => {
  it('is kept while they change, until the window or the land does', () => {
    const root = document.createElement('div')
    root.innerHTML = '<div id="host"></div><div data-band></div>'
    root.setAttribute('data-scene-root', '')
    let tall = 282
    Object.defineProperty(root.querySelector('[data-band]'), 'offsetHeight', { get: () => tall })
    const s = Object.create(RidgeStage.prototype)
    Object.assign(s, { host: root.querySelector('#host'), land: {} })
    const at = { width: 900, height: 754 }
    expect(s.bandHeight(at)).toBe(282)
    tall = 353
    expect(s.bandHeight(at)).toBe(282)
    expect(s.bandHeight({ ...at, width: 800 })).toBe(353)
    tall = 300
    s.land = {}
    expect(s.bandHeight({ ...at, width: 800 })).toBe(300)
  })
})
