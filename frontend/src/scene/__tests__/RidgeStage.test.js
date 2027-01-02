import { describe, expect, it } from 'vitest'
import { AXIS, GRID } from '../terrain'
import { camera, project } from '../camera'
import { RidgeStage } from '../RidgeStage'

const { W, H, X0, Z0, C } = GRID

/**
 * A stage with its land up and nothing drawn: pointed hills of a given height at given places,
 * and names as wide as they are long.
 */
function stage(hills, { shown = hills[0].id, small = false, short = false, nameless = false } = {}) {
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
      : short
      ? { w: 644, h: 252, small: false, short, project: false, inset: 0, foot: 238 }
      : { w: 1440, h: 900, small: false, project: false, inset: 43, foot: 640 },
    nameWidths: {},
    // A Chinese character is twice as wide as a letter.
    textWidth: e => [...e.textContent].reduce((sum, ch) => sum + (ch > '\u2e80' ? 14 : 7), 0),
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

  it('leave room for how wide a name is, not for how many characters it has', () => {
    const lit = { id: 'lit', x: 11, z: 5, top: 0.6 }, next = { id: 'next', x: 4, z: 1, top: 1.4, n: 2 }, first = { id: 'first', x: 2, z: 1, top: 1.4, n: 3 }
    const letters = stage([lit, { ...first, name: 'Ten letter' }, next])
    expect([letters.open.first, letters.open.next]).toEqual(['after', 'after'])
    const s = stage([lit, { ...first, name: '電商後台改版與會員整合專案' }, { ...next, name: '內部工具整理' }])
    const wide = id => s.nameWidths[id] + 11, x = id => s.at(...s.land.rows.find(r => r.id === id).peak)[0]
    const span = id => (s.open[id] === 'after' ? [x(id), x(id) + wide(id)] : [x(id) - wide(id), x(id)])
    const [a, b] = ['first', 'next'].filter(id => s.open[id]).map(span)
    expect(!b || a[1] <= b[0] || b[1] <= a[0]).toBe(true)
  })

  it('are placed again when their own typeface arrives', () => {
    const s = stage([front, { id: 'far', name: 'Far away', x: 2.5, z: 1, top: 1.4 }]), narrow = s.textWidth
    s.kick = () => {}
    expect(s.open.far).toBe('after')
    // The one that stood in for it was so wide that there was no room.
    s.textWidth = e => narrow(e) * 30
    s.reset()
    expect(s.open.far).toBeUndefined()
    s.textWidth = narrow
    s.reset()
    expect(s.open.far).toBe('after')
  })

  it('stand clear of the corners of the frame around the lit mountain', () => {
    const s = stage([{ ...front, x: 8, top: 1.2 }, { id: 'small', x: 1, z: 3, top: 0.3 }]), small = s.land.rows[1]
    const { left, right, top } = s.frameAt(camera(s.to, s.box), s.footTo), room = s.nameWidths.small + 11
    const hits = (from, y) => [left, right - 15].some(c => from < c + 15 && from + room > c) && y - 24 < top + 15 && y > top
    // Its summit carried past the frame at every height: the name would meet a corner somewhere.
    let met = 0, kept = 0
    for (let x = 4; x < 12; x += 0.1) for (let y = 0.6; y < 2; y += 0.1) {
      small.peak = [x, y, 3]
      const [px, py] = s.at(x, y, 3), side = s.chooseLabels().small
      if (hits(px, py) || hits(px - room, py)) met++
      if (side) { kept++; expect(hits(side === 'before' ? px - room : px, py)).toBe(false) }
    }
    expect(met).toBeGreaterThan(20)
    expect(kept).toBeGreaterThan(20)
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

describe('the band of words under the picture', () => {
  function banded(start) {
    const root = document.createElement('div')
    root.innerHTML = '<div id="host"></div><div data-band></div>'
    root.setAttribute('data-scene-root', '')
    const band = root.querySelector('[data-band]'), host = root.querySelector('#host')
    const now = { words: start, width: 900, height: 754 }
    // A band is as tall as its words, or as it is held.
    Object.defineProperty(band, 'offsetHeight', { get: () => Math.max(now.words, parseFloat(band.style.minHeight) || 0) })
    host.getBoundingClientRect = () => ({ width: now.width, height: now.height })
    const s = stage([front, behind])
    Object.assign(s, { host, kick: () => {} })
    s.box.foot = s.box.h - s.bandHeight(now)
    s.settle()
    return { s, now, band }
  }

  it('does not shrink while the window keeps its size', () => {
    const { s, now, band } = banded(302)
    now.words = 252
    expect(s.bandHeight(now)).toBe(302)
    expect(band.offsetHeight).toBe(302)
  })

  it('is measured again in a window of another size', () => {
    const { s, now, band } = banded(302)
    now.words = 252
    now.width = 1100
    expect(s.bandHeight(now)).toBe(252)
    expect(band.offsetHeight).toBe(252)
  })

  it('takes the mountains up with it when the words need more room', () => {
    const { s, now, band } = banded(282)
    const { foot } = s.box
    now.words = 353
    s.grow()
    expect(s.box.foot).toBe(foot - 71)
    expect(band.offsetHeight).toBe(353)
    // A glide from where they stood, not a jump.
    expect(s.edgeFrom).toBe(foot)
    expect(s.span).toBeGreaterThanOrEqual(600)
  })

  it('leaves the mountains where they are for words that wrap beside a panel', () => {
    const { s, now, band } = banded(282)
    const { foot } = s.box
    s.setCover(500)
    now.words = 379
    s.grow()
    expect(s.box.foot).toBe(foot)
    // The names of the months keep out of its way.
    expect(s.raised).toBe(97)
    now.words = 282
    s.setCover(0)
    s.grow()
    expect(s.box.foot).toBe(foot)
    expect(s.raised).toBe(0)
    expect(band.offsetHeight).toBe(282)
  })

  it('takes them up when a panel closes on words that grew meanwhile', () => {
    const { s, now } = banded(282)
    const { foot } = s.box
    s.setCover(500)
    now.words = 353
    s.grow()
    expect(s.box.foot).toBe(foot)
    s.setCover(0)
    expect(s.box.foot).toBe(foot - 71)
    expect(s.raised).toBe(0)
  })

  it('is measured again when a panel closes over a window that changed size meanwhile', () => {
    const { s, now, band } = banded(282)
    s.setCover(500)
    Object.assign(now, { words: 379, width: 1100 })
    s.bandHeight(now)
    s.resize = () => s.bandHeight(now)
    now.words = 282
    s.setCover(0)
    expect(band.offsetHeight).toBe(282)
  })
})

describe('a frame', () => {
  it('stamped before the choice it draws still stands where the camera was', () => {
    const s = stage([front, behind])
    Object.assign(s, { kick: () => {}, renderer: { draw: () => {} }, drawRange: () => {}, lead: { now: [0, 0], to: [0, 0] }, born: -1e5, still: true, host: { dataset: {} } })
    s.settle()
    s.select('behind', { wide: false })
    const { from } = s
    s.frame(s.began - 12)
    expect(s.view).toEqual(from)
    s.frame(s.began + 5)
    expect(s.view).toEqual(s.to)
  })
})

describe('a project with no mountain', () => {
  const far = { id: 'far', x: 2.5, z: 1, top: 1.4 }

  it('lights no other in its place, and gives the light back after', () => {
    const s = stage([front, behind, far])
    s.kick = () => {}
    s.settle()
    s.select('all of it failed')
    expect(s.lit).toBeNull()
    expect(s.tag.front.className).not.toContain('is-on')
    expect(Object.values(s.open)).not.toContain(true)
    s.select('far')
    expect(s.lit.id).toBe('far')
    expect(s.tag.far.className).toContain('is-on')
  })

  it('leaves every mountain in the same light once the last one has faded', () => {
    const drawn = [], s = stage([front, behind, far])
    Object.assign(s, { kick: () => {}, renderer: { draw: d => drawn.push(d) }, drawRange: () => {}, lead: { now: [0, 0], to: [0, 0] }, born: -1e5, host: { dataset: {} } })
    s.settle()
    s.select('all of it failed')
    // From nought and not from the clock, whose fractions leave the last frame a hair short.
    s.began = 0
    for (const part of [0, 0.2, 0.5, 1]) s.frame(s.span * part)
    expect(drawn.map(d => +d.sel.toFixed(6))).toEqual([1, 0.5, 0, 0])
    expect(s.before).toBeNull()
  })

  it('shows the latest months on a phone, wherever the light was, with two names at most', () => {
    const near = { id: 'near', x: 10.6, z: 1, top: 1.4 }, s = stage([front, behind, far, near], { small: true })
    s.kick = () => {}
    s.settle()
    for (const id of ['far', 'front']) {
      s.select(id)
      s.select('all of it failed')
      expect(s.at(12, 0, 7.5)[0]).toBeCloseTo(390 - 36, 0)
      const named = Object.keys(s.open)
      expect(named.length).toBeGreaterThan(0)
      expect(named.length).toBeLessThanOrEqual(2)
    }
  })

  it('leaves the picture as it was where nothing was asked for', () => {
    const s = stage([front, behind])
    s.kick = () => {}
    s.settle()
    s.select(null)
    expect(s.lit.id).toBe('front')
  })
})

describe('where a mountain can be asked about', () => {
  it('is from its ridge to its foot, and not the gap between two of its hills', () => {
    const s = stage([{ ...front, x: 4 }, behind]), row = s.land.rows[0]
    row.xs = [4, 9]
    Object.assign(s, { view: s.to, edge: s.box.foot, fold: 0, tags: { getBoundingClientRect: () => ({ left: 100, top: 50 }) } })
    const on = (x, y) => { const p = s.at(x, y, row.z); return s.bodyOf(row).some(r => p[0] + 100 > r.left && p[0] + 100 < r.right && p[1] + 50 > r.top && p[1] + 50 < r.bottom) }
    expect(on(4, 0.3)).toBe(true)
    expect(on(6.5, 0.05)).toBe(false)
    expect(on(4, 1.2)).toBe(false)
  })
})

describe('a strip, as on a phone held sideways', () => {
  const far = { id: 'far', x: 2.5, z: 1, top: 2.3 }

  it('has the whole range in it, and the lit name under the line along the top, however high the land', () => {
    for (const hill of [far, behind, front]) {
      const s = stage([far, behind, front], { shown: hill.id, short: true }), row = s.shown
      expect(s.at(...row.peak)[1] - 24 - s.liftTo - 33).toBeGreaterThanOrEqual(53)
      expect(s.at(0, 0, 7.5)[0]).toBeGreaterThan(0)
      expect(s.at(AXIS, 0, 7.5)[0]).toBeLessThan(644)
    }
  })

  it('keeps the months over the words under it, whichever mountain is lit', () => {
    for (const hill of [far, behind, front]) {
      const s = stage([far, behind, front], { shown: hill.id, short: true })
      for (const x of [0, AXIS]) expect(s.at(x, 0, 7.5)[1] + 9 + 18).toBeLessThan(252)
    }
  })
})
