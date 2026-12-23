import { AXIS, GRID, SUN, findPeak } from './terrain'
import { AXIS_Z, DIST, camera, matrix, mix, project as toScreen, stand } from './camera'
import { createRenderer } from './renderer'

const SMALL = '(max-width: 768px)'
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }

/**
 * The picture and the lettering pinned to it (ADR-0176).
 *
 * Owns a canvas, an SVG and a layer of labels, and keeps the three on one camera.
 * It draws a frame only while something is moving; a page left open costs nothing.
 *
 * `mode: 'range'` is the Overview: every mountain, one of them lit.
 * `mode: 'peak'` is a project: its own mountain, folding up as the page scrolls.
 * `mode: 'bare'` is the land alone, with no names and no dates.
 * `look` moves the picture aside for words beside it: `{ at, zoom }`, the lit mountain's
 * place across the width and how much closer to stand.
 */
/** Raise a land ahead of time, so that cutting to it later is a read and not a wait. */
export function warmLand(land, key) {
  if (typeof Worker === 'undefined' || !land.rows.length) return { done: Promise.resolve(), cancel: () => {} }
  const worker = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' })
  const done = new Promise(resolve => { worker.onmessage = () => { worker.terminate(); resolve() } })
  worker.postMessage({ key, rows: land.rows.map(r => ({ z: r.z, xs: r.xs })) })
  return { done, cancel: () => worker.terminate() }
}

export class RidgeStage {
  constructor({ host, svg, tags, mode, look = null, still = false, onPick, onReady }) {
    // The stage makes its own canvas: a context handed back on `destroy` stays lost
    // for the life of its element, so a remount needs a fresh one.
    const canvas = document.createElement('canvas')
    host.replaceChildren(canvas)
    Object.assign(this, { host, canvas, svg, tags, mode, look, still, onPick, onReady })
    this.renderer = createRenderer(canvas)
    this.ready = false
    this.fold = 0
    this.dots = []
    this.hot = null
    this.labels = {}
    this.lead = { now: [0, 0], to: [0, 0] }
    this.onResize = () => (this.ready ? this.resize() : this.drawSky())
    this.onPointer = e => {
      if (!this.ready || this.still || this.mode === 'peak') return
      this.lead.to[0] = -(e.clientX / window.innerWidth - 0.5) * 0.05
      this.kick()
    }
    window.addEventListener('resize', this.onResize)
    this.drawSky()
    if (window.matchMedia?.('(hover: hover)').matches) window.addEventListener('pointermove', this.onPointer, { passive: true })
  }

  /** The light is there from the first frame; only the land takes time to rise. */
  drawSky() {
    const rect = this.host.getBoundingClientRect()
    if (!this.renderer || !rect.width) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = rect.width * dpr
    this.canvas.height = rect.height * dpr
    this.renderer.draw({})
  }

  destroy() {
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('pointermove', this.onPointer)
    cancelAnimationFrame(this.raf)
    clearTimeout(this.soon)
    this.worker?.terminate()
    this.renderer?.destroy()
    this.canvas.remove()
    this.tags?.replaceChildren()
    this.svg?.replaceChildren()
    this.dead = true
  }

  /** `land` is a planLand() result; `key` names the ground so it is raised once a day. */
  setLand(land, key) {
    if (!this.renderer || typeof Worker === 'undefined' || !land.rows.length) return
    // A beat later, not now: a mount that is undone at once (React's development
    // double-mount, a quick click through) would otherwise start a worker only to kill
    // it mid-download, which leaves a request that never completes.
    clearTimeout(this.soon)
    this.soon = setTimeout(() => this.startLand(land, key), 0)
  }

  startLand(land, key) {
    this.worker?.terminate()
    this.worker = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }) => {
      this.worker.terminate()
      this.worker = null
      if (this.dead) return
      const first = !this.ready
      this.land = land
      this.ground = data[0]
      this.renderer.setGround(data)
      const heightAt = (x, z) => {
        const i = Math.max(0, Math.min(GRID.W - 1, Math.round((x - GRID.X0) / GRID.C)))
        const j = Math.max(0, Math.min(GRID.H - 1, Math.round((z - GRID.Z0) / GRID.C)))
        return this.ground[4 * (j * GRID.W + i)]
      }
      for (const r of land.rows) r.peak = findPeak(r, heightAt)
      this.ready = true
      this.shown = land.rows.find(r => r.id === this.wanted) || land.rows[land.rows.length - 1]
      this.before = this.shown
      this.build()
      if (first) this.born = performance.now()
      this.resize()
      this.onReady?.(key)
    }
    this.worker.postMessage({ key, rows: land.rows.map(r => ({ z: r.z, xs: r.xs })) })
  }

  /** Where to stand from the next land on (or now, if nothing else is about to change). */
  setLook(look) {
    this.look = look
    if (this.ready) this.resize()
  }

  setLabels(labels) {
    this.labels = labels
    if (this.ready) { this.dress(); this.settle() }
  }

  /** `wide` frames the whole range; otherwise the camera leans towards the choice. */
  select(id, { wide = true } = {}) {
    this.wanted = id
    this.wide = wide
    if (!this.ready || !this.box) return
    const next = this.land.rows.find(r => r.id === id) || this.shown
    this.before = this.shown
    this.shown = next
    const from = { ...this.view }
    this.aim()
    this.from = from
    this.footFrom = this.foot
    this.began = performance.now()
    const parked = this.before === next && from.x === this.to.x && from.az === this.to.az
    this.span = this.still || parked ? 1 : 1500
    this.dress()
    this.kick()
  }

  setFold(fold) { if (fold !== this.fold) { this.fold = fold; if (this.ready) this.kick() } }
  setDots(dots) { this.dots = dots; if (this.ready) this.kick() }
  setHot(id) { if (id !== this.hot) { this.hot = id; if (this.ready) this.kick() } }

  resize() {
    if (!this.ready) return
    const rect = this.host.getBoundingClientRect()
    if (!rect.width) return
    const small = !!window.matchMedia?.(SMALL).matches
    const rail = small ? null : document.querySelector('.kt-mini-rail')?.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const band = this.host.closest('[data-scene-root]')?.querySelector('[data-band]')
    this.box = {
      w: rect.width, h: rect.height, small, project: this.mode === 'peak', hero: rect.height,
      // With no rail the picture keeps the page's own margin instead.
      inset: rail ? Math.max(0, rail.right - rect.left) : 43,
      look: small ? null : this.look,
      foot: this.look?.foot && !small ? rect.height * this.look.foot : rect.height - (band && !small ? band.offsetHeight : small ? 14 : 0),
    }
    this.canvas.width = rect.width * dpr
    this.canvas.height = rect.height * dpr
    this.aim()
    this.settle()
  }

  // Jump to where the camera should be, with no travel.
  settle() {
    this.from = { ...this.to }
    this.view = { ...this.to }
    this.footFrom = this.footTo
    this.foot = this.footTo
    this.span = 1
    this.began = 0
    this.kick()
  }

  aim() {
    const p = this.shown
    this.box.look = this.box.small ? null : this.look
    this.to = stand(p.peak, { small: this.box.small, project: this.box.project, look: this.box.look, wide: this.wide })
    if (this.box.look?.top) this.frameUp(p)
    const a = p.xs[0], b = p.xs[p.xs.length - 1]
    this.footTo = [Math.max(a, p.peak[0] - 1.3) - 0.62, Math.min(b, p.peak[0] + 1.3) + 0.62, p.z + 0.45, p.peak[1]]
    this.open = this.mode === 'range' ? this.chooseLabels() : {}
    this.dress()
  }

  // A portrait rather than a view: the mountain's own foot stands at `foot`, wherever in
  // the range it is, and the camera goes as close as keeps its summit under `top`.
  frameUp(p) {
    const { h } = this.box, look = this.look, want = h * look.foot
    const at = y => { const c = camera(this.to, this.box); return toScreen(c, p.peak[0], y, p.z)[1] }
    this.box.foot = want
    const rise = at(0) - at(p.peak[1])
    this.box.look = { ...look, zoom: Math.min(look.most, look.zoom * Math.min(want - look.top, h * 0.42) / rise) }
    this.box.foot += want - at(0)
  }

  /* ---- labels ---- */
  build() {
    this.tags.replaceChildren()
    this.svg.replaceChildren()
    this.tag = {}
    this.axis = []
    if (this.mode !== 'range') return
    for (const r of this.land.rows) {
      const b = el('button')
      b.type = 'button'
      b.onclick = () => this.onPick?.(r.id, r === this.shown)
      this.tag[r.id] = b
      this.tags.append(b)
    }
    // At most eight month names: past that they run into each other.
    const step = Math.ceil(this.land.months.length / 8)
    this.land.months.forEach((m, i) => {
      if (i % step) return
      const e = el('div', 'ridge-ax', this.monthName(m.t))
      this.tags.append(e)
      this.axis.push([e, m.x])
    })
    this.today = el('div', 'ridge-ax is-now', this.labels.today || '')
    this.tags.append(this.today)
  }

  monthName(t) {
    return new Intl.DateTimeFormat(this.labels.locale || undefined, { month: 'short', timeZone: 'UTC' }).format(t)
  }

  dress() {
    if (this.mode !== 'range' || !this.tag) return
    for (const r of this.land.rows) {
      const b = this.tag[r.id], on = r === this.shown, info = this.labels.rows?.[r.id] || {}
      b.className = `ridge-tag${on ? ` is-on${info.calm ? ' is-calm' : ''}` : this.open?.[r.id] ? '' : ' is-dot'}`
      b.setAttribute('aria-label', info.full || r.name)
      b.replaceChildren(info.name || r.name, el('span', '', on ? info.note || '' : ` ${info.count ?? ''}`))
    }
    if (this.today) this.today.textContent = this.labels.today || ''
  }

  // Names go up only where there is sky behind them and no other name in the way.
  chooseLabels() {
    const { box } = this, c = camera(this.to, box), open = {}, taken = []
    const columns = new Float32Array(Math.ceil(box.w / 8) + 1).fill(1e4)
    for (let j = 0; j < GRID.H; j += 7) for (let i = 0; i < GRID.W; i += 5) {
      const y = this.ground[4 * (j * GRID.W + i)]
      if (y < 0.15) continue
      const q = toScreen(c, GRID.X0 + i * GRID.C, y, GRID.Z0 + j * GRID.C), b = q[0] / 8 | 0
      if (b >= 0 && b < columns.length && q[1] < columns[b]) columns[b] = q[1]
    }
    const clear = (a, b, y) => {
      for (let i = Math.max(0, a / 8 | 0); i <= b / 8 && i < columns.length; i++) if (y > columns[i] - 6) return false
      return true
    }
    const [sx, sy] = toScreen(c, ...this.shown.peak), sw = this.shown.name.length * 11 + 20
    taken.push([sx - sw / 2, sy - 84, sx + sw / 2, sy - 14])
    open[this.shown.id] = true
    if (box.small) return open
    let n = 0
    for (const r of [...this.land.rows].sort((a, b) => b.xs.length - a.xs.length)) {
      if (r === this.shown || n >= 4) continue
      const [x, y] = toScreen(c, ...r.peak), q = [x + 4, y - 24, x + r.name.length * 7.1 + 34, y]
      if (q[0] < box.inset + 10 || q[2] > box.w - 10 || !clear(q[0] + 8, q[2], q[3] - 4)) continue
      if (taken.some(o => q[0] < o[2] + 8 && q[2] + 8 > o[0] && q[1] < o[3] + 4 && q[3] + 4 > o[1])) continue
      taken.push(q)
      open[r.id] = true
      n++
    }
    return open
  }

  /* ---- frame ---- */
  kick() { this.raf ||= requestAnimationFrame(t => this.frame(t)) }

  frame(now) {
    this.raf = 0
    if (this.dead) return
    const k = this.span ? Math.min(1, (now - this.began) / this.span) : 1, e = ease(k)
    for (const n of ['x', 'az', 'k']) this.view[n] = mix(this.from[n], this.to[n], e)
    this.foot = this.footTo.map((v, i) => mix(this.footFrom[i], v, e))
    const age = (now - this.born) / 1700
    const rise = this.still ? 1 : 1 - Math.pow(1 - Math.min(1, Math.max(0, age)), 4)
    this.lead.now[0] += (this.lead.to[0] - this.lead.now[0]) * 0.08
    const c = camera({ ...this.view, az: this.view.az + this.lead.now[0] }, { ...this.box, fold: this.fold })
    // Changing mountain: the light leaves one before it lands on the next.
    const same = this.before === this.shown
    const sel = same ? Math.min(1, Math.max(0, this.still ? 1 : age)) : k < 0.4 ? 1 - k * 2.5 : Math.min(1, Math.max(0, k * 1.6 - 0.6))
    const lit = !same && k < 0.4 ? this.before : this.shown
    this.renderer.draw({
      matrix: matrix(c), eye: c.pos, distance: DIST, sun: SUN, rise, sel,
      spots: lit.xs.map(x => [x, lit.z]), solo: this.box.project ? 1 : 0,
    })
    if (this.box.project) this.drawPeak(c)
    else if (this.mode === 'range') this.drawRange(c, rise, same ? Math.min(1, rise) : Math.max(0, (k - 0.45) / 0.55))
    if (k < 1 || rise < 0.9995 || Math.abs(this.lead.to[0] - this.lead.now[0]) > 0.0002) this.kick()
    else if (!same) this.before = this.shown
    this.host.dataset.settled = this.raf ? '' : '1'
  }

  drawRange(c, rise, grow) {
    const { box } = this
    const at = (e, x, y, centred = '') => { e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${centred}` }
    const mid = ' translateX(-50%)'
    // Orange means late: a project with nothing late is marked in plain ink.
    const mark = this.labels.rows?.[this.shown.id]?.calm ? '#eceeef' : '#ff9a4a'
    let g = ''
    const line = (a, b, s) => { g += `<path d="M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}" ${s}/>` }
    line(toScreen(c, 0, 0, AXIS_Z), toScreen(c, AXIS, 0, AXIS_Z), 'stroke="#fff" stroke-opacity=".28"')
    for (const [e, x] of this.axis) {
      const p = toScreen(c, x, 0, AXIS_Z), end = toScreen(c, AXIS, 0, AXIS_Z)
      e.style.opacity = p[0] > (box.small ? 14 : box.inset - 20) && p[0] < end[0] - 34 ? 1 : 0
      at(e, p[0], p[1] + 9, mid)
    }
    const end = toScreen(c, AXIS, 0, AXIS_Z)
    g += `<rect x="${end[0] - 2.5}" y="${end[1] - 2.5}" width="5" height="5" fill="#eceeef"/>`
    this.today.style.opacity = end[0] > 0 && end[0] < box.w + 4 ? 1 : 0
    at(this.today, end[0], end[1] + 9, mid)

    for (const r of this.land.rows) {
      const on = r === this.shown, dot = !on && !this.open[r.id], b = this.tag[r.id]
      const q = toScreen(c, r.peak[0], r.peak[1] * rise, r.peak[2])
      if (!box.small || on) {
        const z = dot ? 3 : 5
        g += `<rect x="${q[0] - z / 2}" y="${q[1] - z / 2}" width="${z}" height="${z}" fill="${on ? mark : '#d8dcdf'}" fill-opacity="${dot ? 0.3 : 1}"/>`
      }
      if (on) at(b, Math.max(box.small ? 6 : box.inset, Math.min(q[0] - b.offsetWidth / 2, box.w - b.offsetWidth - 8)), q[1] - b.offsetHeight - (box.small ? 20 : 24))
      else at(b, q[0] + (dot ? 0 : 2), q[1] - (dot ? 0 : 24))
      b.style.visibility = (box.small && !on) || this.labels.nameless ? 'hidden' : 'visible'
    }

    // A mountain on its own needs no pointing out.
    const alone = this.land.rows.length === 1
    const [x0, x1, z, top] = this.foot, a = toScreen(c, x0, 0, z), d = toScreen(c, x1, 0, z)
    const y0 = Math.min(toScreen(c, (x0 + x1) / 2, top, z)[1] - 26, toScreen(c, ...this.shown.peak)[1] - 14)
    const y1 = Math.max(a[1], d[1]) + 14
    if (!alone) for (const [x, s] of [[a[0], 1], [d[0], -1]]) for (const [y, v] of [[y0, 1], [y1, -1]]) {
      g += `<path d="M${x},${y + 15 * v}V${y}H${x + 15 * s}" fill="none" stroke="#fff" stroke-opacity=".8"/>`
    }
    const from = this.shown.xs[0], to = this.shown.xs[this.shown.xs.length - 1], m = (from + to) / 2, w = (to - from) / 2 * grow + 0.01
    line(toScreen(c, m - w, 0, AXIS_Z), toScreen(c, m + w, 0, AXIS_Z), `stroke="${mark}" stroke-width="2"`)
    this.svg.innerHTML = g
  }

  drawPeak(c) {
    const { box } = this, o = Math.max(0, 1 - this.fold * 3)
    this.svg.style.opacity = o
    if (!o) return
    const left = box.small ? 16 : box.w * 0.47, pt = x => toScreen(c, x, 0, AXIS_Z), a = pt(0), b = pt(AXIS)
    const x0 = Math.max(left, a[0]), x1 = Math.min(box.w + 10, b[0]), y = x => a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    let g = `<path d="M${x0},${y(x0)}L${x1},${y(x1)}" stroke="#fff" stroke-opacity=".26"/>`
    for (const m of this.land.months) {
      const p = pt(m.x)
      if (p[0] > left + 10 && p[0] < box.w - 20) g += `<text x="${p[0]}" y="${p[1] + 22}" fill="#979fa5" font-size="13" text-anchor="middle">${this.monthName(m.t)}</text>`
    }
    const mark = (d, hot) => {
      const p = pt(this.land.x(d.t)), z = hot ? 9 : 4
      if (p[0] <= left) return
      g += `<rect x="${p[0] - z / 2}" y="${p[1] - z / 2}" width="${z}" height="${z}" fill="${hot ? '#fff' : d.failed ? '#f0808d' : '#ff9a4a'}"/>`
      if (hot) g += `<text x="${p[0]}" y="${p[1] - 13}" fill="#fff" font-size="14" text-anchor="middle" stroke="#0b0c0e" stroke-width="4" paint-order="stroke">${d.label}</text>`
    }
    for (const d of this.dots) if (d.id !== this.hot) mark(d, false)
    const hot = this.dots.find(d => d.id === this.hot)
    if (hot) mark(hot, true)
    this.svg.innerHTML = g
  }
}
