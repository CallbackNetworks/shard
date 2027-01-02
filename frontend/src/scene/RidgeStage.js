import { AXIS, GRID, SX, findPeak } from './terrain'
import { AXIS_Z, DIST, camera, mix, project as toScreen, stand } from './camera'
import { createRenderer, plainStep } from './renderer'

const SMALL = '(max-width: 768px)'
// The flat ground the range stands on: from before the first month to past today, and from
// behind the furthest mountain to the axis.
const PLAIN = { from: -1.6, to: AXIS + 1.6, far: -1.5, near: AXIS_Z }
// How far down the line along the top reaches where the picture is a strip.
const STRIP_TOP = 54
// How long the two arms of a corner of the frame around the lit mountain are.
const CORNER = 15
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
/**
 * Raise a land in a worker. `stop` gives up on it.
 *
 * A worker terminated while its own script is still arriving leaves that request open
 * for good, and a page with a request open never looks idle to anything waiting for it
 * to (a screenshot, a test). So a worker says when it is up, and one stopped before that
 * is terminated the moment it does.
 */
function raiseLand(land, key, onGround) {
  const worker = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' })
  let up = false, wanted = true
  worker.onmessage = ({ data }) => {
    if (data === 'up') {
      up = true
      if (!wanted) worker.terminate()
      return
    }
    worker.terminate()
    if (wanted) onGround(data)
  }
  worker.postMessage({ key, rows: land.rows.map(r => ({ z: r.z, xs: r.xs })) })
  return { stop: () => { wanted = false; if (up) worker.terminate() } }
}

/** Raise a land ahead of time, so that cutting to it later is a read and not a wait. */
export function warmLand(land, key) {
  if (typeof Worker === 'undefined' || !land.rows.length) return { done: Promise.resolve(), cancel: () => {} }
  let job = null
  const done = new Promise(resolve => { job = raiseLand(land, key, resolve) })
  return { done, cancel: () => job.stop() }
}

export class RidgeStage {
  constructor({ host, svg, tags, mode, look = null, still = false, onPick, onReady }) {
    // The stage makes its own canvas, so a remount starts from a clean one.
    const canvas = document.createElement('canvas')
    host.replaceChildren(canvas)
    Object.assign(this, { host, canvas, svg, tags, mode, look, still, onPick, onReady })
    this.renderer = createRenderer(canvas)
    this.ready = false
    this.fold = 0
    this.dots = []
    this.nameWidths = {}
    this.hot = null
    this.labels = {}
    this.cover = 0
    this.raised = 0
    this.lead = { now: [0, 0], to: [0, 0] }
    this.onResize = () => (this.ready ? this.resize() : this.drawSky())
    // The land is drawn in the theme's ink, so a change of theme is a redraw.
    this.theme = new MutationObserver(() => requestAnimationFrame(() => { if (!this.dead) this.onResize() }))
    this.theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    this.onPointer = e => {
      if (!this.ready || this.still || this.mode === 'peak') return
      this.lead.to[0] = -(e.clientX / window.innerWidth - 0.5) * 0.05
      this.kick()
    }
    // Names are placed by how wide they are, and that changes when their own typeface is in.
    this.onType = () => this.reset()
    document.fonts?.addEventListener?.('loadingdone', this.onType)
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
    document.fonts?.removeEventListener?.('loadingdone', this.onType)
    cancelAnimationFrame(this.raf)
    clearTimeout(this.soon)
    this.worker?.stop()
    this.watch?.disconnect()
    this.words?.disconnect()
    this.theme?.disconnect()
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
    this.worker?.stop()
    this.worker = raiseLand(land, key, data => {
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
      this.shown = this.find(this.wanted) || land.rows[land.rows.length - 1]
      this.before = this.lit
      this.build()
      if (first) this.born = performance.now()
      this.resize()
      this.onReady?.(key)
    })
  }

  /** Where to stand from the next land on (or now, if nothing else is about to change). */
  setLook(look) {
    this.look = look
    if (this.ready) this.resize()
  }

  // Type that was still loading has arrived.
  reset() {
    if (!this.ready || !this.box || this.mode !== 'range') return
    this.aim()
    this.settle()
  }

  /** How much of the picture's right side a panel stands over, in pixels. */
  setCover(cover) {
    if (cover === this.cover) return
    this.cover = cover
    if (!cover) this.raised = 0
    if (!this.ready) return
    // Measured beside a panel, the band is as tall as words that were short of room.
    if (!cover && this.band?.beside) { this.band = null; this.resize() }
    // And words that came while it was open may need more room than there was before.
    else if (!cover && this.band) this.grow()
    this.kick()
  }

  setLabels(labels) {
    this.labels = labels
    // The page can change language under a picture that is already up.
    this.axis?.forEach(([e, , t]) => { e.textContent = this.monthName(t) })
    if (!this.ready) return
    this.dress()
    // Another language is another width, and so another piece of sky for the name.
    if (this.box) this.aim()
    this.settle()
  }

  // The row of a project, if it has a mountain. One without open work has none, and on the
  // Overview the words can still be about it: then no mountain is lit, for any other would
  // answer for it.
  find(id) {
    const row = this.land.rows.find(r => r.id === id)
    this.unlit = this.mode === 'range' && id != null && !row
    return row
  }

  /** The mountain the light is on. */
  get lit() { return this.unlit ? null : this.shown }

  /** `wide` frames the whole range; otherwise the camera leans towards the choice. */
  select(id, { wide = true } = {}) {
    this.wanted = id
    this.wide = wide
    if (!this.ready || !this.box) return
    this.before = this.lit
    this.shown = this.find(id) || this.shown
    const same = this.before === this.lit
    const from = { ...this.view }
    this.aim()
    this.from = from
    this.footFrom = this.before ? this.foot : this.footTo
    this.edgeFrom = this.edge
    // Another name is another height: it starts at its own, not where the last one was.
    this.liftFrom = same ? this.lift : this.liftTo
    this.began = performance.now()
    const parked = same && from.x === this.to.x && from.az === this.to.az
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
    // A strip rather than a screen (a phone on its side): the page says so in its stylesheet.
    const short = this.mode === 'range' && !!parseInt(getComputedStyle(this.host).getPropertyValue('--ridge-short'), 10)
    const small = !short && !!window.matchMedia?.(SMALL).matches
    const rail = small ? null : document.querySelector('.kt-mini-rail')?.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.box = {
      w: rect.width, h: rect.height, small, short, project: this.mode === 'peak', hero: rect.height,
      // With no rail the picture keeps the page's own margin instead.
      inset: rail ? Math.max(0, rail.right - rect.left) : 43,
      look: this.lookFor(small),
      foot: this.lookFor(small)?.foot ? rect.height * this.lookFor(small).foot : rect.height - (small || short ? 14 : this.bandHeight(rect)),
    }
    if ((small || short) && this.band) { this.bandEl.style.minHeight = ''; this.band = null }
    if (this.band) this.box.rest = rect.height - this.band.rest
    this.canvas.width = rect.width * dpr
    this.canvas.height = rect.height * dpr
    // The words can change size with no resize of the window (another language, a
    // font arriving), and the land has to be drawn again around them.
    if (this.mode === 'bare' && !this.watch && typeof ResizeObserver !== 'undefined') {
      this.watch = new ResizeObserver(() => { if (this.ready && !this.dead) this.kick() })
      for (const el of this.host.closest('[data-scene-root]')?.querySelectorAll('[data-keep]') || []) this.watch.observe(el)
    }
    this.aim()
    this.settle()
  }

  // The band of words under the picture is as tall as what it says. While the window keeps
  // its size the band only ever grows, so that choosing a project, a new theme or a panel
  // moves neither its edge nor the mountains that stand on it.
  bandHeight(rect) {
    const el = this.bandEl ||= this.host.closest('[data-scene-root]')?.querySelector('[data-band]')
    if (!el) return 0
    if (this.band?.width !== rect.width || this.band.height !== rect.height) {
      el.style.minHeight = ''
      this.band = { width: rect.width, height: rect.height, rest: el.offsetHeight, tall: 0, beside: !!this.cover }
    }
    this.band.tall = Math.max(this.band.tall, el.offsetHeight)
    el.style.minHeight = `${this.band.tall}px`
    if (!this.words && typeof ResizeObserver !== 'undefined') {
      this.words = new ResizeObserver(() => this.grow())
      this.words.observe(el)
    }
    return this.band.tall
  }

  // The words need more room than any before them: the mountains go up with the edge. Not
  // for words that wrap beside a panel, which have their room back when it closes: there
  // the band goes up over the picture, by `raised`.
  grow() {
    const { box, band } = this
    if (this.dead || !this.ready || !box || box.small || box.short || this.mode !== 'range') return
    const { width, height } = this.host.getBoundingClientRect()
    if (width !== band.width || height !== band.height || this.bandEl.offsetHeight <= band.tall && !this.raised) return
    if (this.cover) { this.raised = Math.max(0, this.bandEl.offsetHeight - band.tall); return this.kick() }
    box.foot = box.h - this.bandHeight(band)
    this.edgeFrom = this.edge
    this.from = { ...this.view }
    this.liftFrom = this.lift
    this.footFrom = this.foot
    this.aim()
    this.began = performance.now()
    this.span = this.still ? 1 : Math.max(600, this.span)
    this.kick()
  }

  // A phone has no room beside the picture, so a look applies there only through its
  // own `phone` part: where the mountain's foot stands and how high its summit may reach.
  lookFor(small) { return small ? this.look?.phone || null : this.look }

  // Words a scene keeps the picture away from: `data-clear` is the sentence beside the
  // axis, `data-keep` anything else the mountain must not stand behind. Each is measured
  // as text and not as the box around it, in the host's own coordinates.
  wordBoxes(selector) {
    const root = this.host.closest('[data-scene-root]')
    if (!root || !document.createRange) return []
    const o = this.host.getBoundingClientRect()
    return [...root.querySelectorAll(selector)].map(el => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const q = range.getBoundingClientRect?.()
      return q?.width ? { left: q.left - o.left, right: q.right - o.left, top: q.top - o.top, bottom: q.bottom - o.top } : null
    }).filter(Boolean)
  }

  clearBox() { return this.wordBoxes('[data-clear]')[0] || null }

  // Jump to where the camera should be, with no travel.
  settle() {
    this.from = { ...this.to }
    this.view = { ...this.to }
    this.footFrom = this.footTo
    this.foot = this.footTo
    this.liftFrom = this.lift = this.liftTo
    this.edgeFrom = this.edge = this.box.foot
    this.span = 1
    this.began = 0
    this.kick()
  }

  aim() {
    const p = this.shown
    this.box.look = this.lookFor(this.box.small)
    this.to = stand(p.peak, { small: this.box.small, short: this.box.short, project: this.box.project, look: this.box.look, wide: this.wide || this.unlit })
    if (this.box.small && this.mode === 'range' && this.labels.nameless) this.whole(p)
    if (this.box.small && this.unlit) this.lately()
    if (this.mode === 'range') {
      // Counted from where the whole range is seen, the same for every mountain, so that
      // no line of the plain comes or goes while the camera travels.
      const home = this.labels.nameless ? this.to : stand(p.peak, { small: this.box.small, wide: true })
      this.every = plainStep(camera(home, { ...this.box, foot: this.box.rest ?? this.box.foot }), PLAIN.near)
    }
    if (this.box.short) this.headroom()
    if (this.box.look?.top) this.frameUp(p)
    if (this.box.project && this.box.small) this.duck(p)
    if (this.box.project && !this.box.small) this.shy()
    const a = p.xs[0], b = p.xs[p.xs.length - 1]
    this.footTo = [Math.max(a, p.peak[0] - 1.3) - 0.62, Math.min(b, p.peak[0] + 1.3) + 0.62, p.z + 0.45, p.peak[1]]
    // The lit name is dressed first: how wide it is decides what stands behind it.
    this.open = this.unlit ? {} : { [p.id]: true }
    this.dress()
    if (this.mode === 'range') this.open = this.chooseLabels()
    this.dress()
  }

  // A portrait rather than a view: the mountain's own foot stands at `foot`, wherever in
  // the range it is, and the camera goes as close as keeps its summit under `top`.
  frameUp(p) {
    const { h, small } = this.box, look = this.box.look, want = h * look.foot
    const at = y => { const c = camera(this.to, this.box); return toScreen(c, p.peak[0], y, p.z)[1] }
    this.box.foot = want
    // How close the camera stands depends on where the foot is, so on a phone, where
    // that pull is strong, one pass leaves the mountain in the wrong place: repeat it.
    for (let n = 0; n < (small ? 6 : 1); n++) {
      const rise = at(0) - at(p.peak[1])
      this.box.look = { ...look, zoom: Math.min(look.most, this.box.look.zoom * Math.min(want - look.top, h * 0.42) / rise) }
      this.box.foot += want - at(0)
    }
  }

  // A page about one project shows all of its mountain, as that project's own page does
  // (ADR-0195). A phone sees less of the range than a long mountain covers: stand over
  // its middle, and back until both ends are in, and today with them when it is near.
  whole(p) {
    const a = p.xs[0] - 1, end = p.xs[p.xs.length - 1] + 1, today = AXIS + 0.9, b = today - end < 3.5 ? Math.max(end, today) : end
    this.to.x = (a + b) / 2
    for (let n = 0; n < 2; n++) {
      const c = camera(this.to, this.box), wide = toScreen(c, b, 0, p.z)[0] - toScreen(c, a, 0, p.z)[0]
      this.to.k *= Math.min(1, (this.box.w - 24) / wide)
    }
  }

  // In a strip a name goes over any summit and still under the line along the top, so the
  // highest mountain says how far back to stand.
  headroom() {
    const room = STRIP_TOP + 34 + this.nameGap()
    for (let n = 0; n < 2; n++) {
      const c = camera(this.to, this.box), y = p => toScreen(c, ...p)[1], foot = y([this.to.x, 0, AXIS_Z])
      const top = Math.min(...this.land.rows.map(r => y(r.peak)))
      if (top < room) this.to.k *= (foot - room) / (foot - top)
    }
  }

  // A phone sees a part of the range, and with no mountain lit that is the latest part:
  // today at the right, as on a wide screen, wherever the light was before.
  lately() {
    const c = camera(this.to, this.box), at = x => toScreen(c, x, 0, AXIS_Z)[0]
    this.to.x += (at(AXIS) - (this.box.w - 36)) / (at(AXIS) - at(AXIS - 1))
  }

  // On a phone the project's sentence sits above its mountain: stand further back
  // until the summit is under the words.
  duck(p) {
    const clear = this.clearBox()
    if (!clear) return
    const at = y => toScreen(camera(this.to, this.box), p.peak[0], y, p.z)[1]
    const ground = at(0), summit = at(p.peak[1]), limit = clear.bottom + 14
    if (summit < limit && ground > limit) this.to.k *= Math.max(0.5, (ground - limit) / (ground - summit))
  }

  // Beside a project's words: no part of the mountain may stand behind them, because
  // lines behind letters cannot be read through. It first moves right, as far as the
  // page allows, and then stands back.
  shy() {
    const words = this.wordBoxes('[data-keep], [data-clear]')
    this.box.shift = 0
    if (!words.length) return
    const land = []
    for (let j = 0; j < GRID.H; j += 6) for (let i = 0; i < GRID.W; i += 3) {
      const y = this.ground[4 * (j * GRID.W + i)]
      if (y >= 0.1) land.push([GRID.X0 + i * GRID.C, y, GRID.Z0 + j * GRID.C])
    }
    for (let n = 0; n < 4; n++) {
      const c = camera(this.to, this.box)
      let need = 0, at = 0, right = -Infinity
      for (const point of land) {
        const [x, y] = toScreen(c, ...point)
        if (x > right) right = x
        for (const w of words) if (y > w.top - 10 && y < w.bottom + 10 && w.right + 28 - x > need) { need = w.right + 28 - x; at = x }
      }
      if (need <= 0) return
      const move = Math.min(need, Math.max(0, this.box.w - 24 - right))
      this.box.shift += move
      const cx = c.cx + move, edge = at + need
      if (need - move > 1) this.to.k *= cx > edge ? Math.max(0.6, (cx - edge) / (cx - at - move)) : 0.6
    }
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
      b.onclick = () => this.onPick?.(r.id, r === this.lit)
      this.tag[r.id] = b
      // On a share page a mountain can be asked about (ADR-0168), by its name or its body.
      b.dataset.ask = `project:${r.name}`
      b.askArea = () => this.bodyOf(r)
      this.tags.append(b)
    }
    // At most eight month names: past that they run into each other.
    const step = Math.ceil(this.land.months.length / 8)
    this.land.months.forEach((m, i) => {
      if (i % step) return
      const e = el('div', 'ridge-ax', this.monthName(m.t))
      this.tags.append(e)
      this.axis.push([e, m.x, m.t])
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
      const b = this.tag[r.id], on = r === this.lit, info = this.labels.rows?.[r.id] || {}
      b.className = `ridge-tag${on ? ` is-on${info.calm ? ' is-calm' : ''}` : this.open?.[r.id] ? '' : ' is-dot'}`
      b.setAttribute('aria-label', info.full || r.name)
      b.replaceChildren(info.name || r.name, el('span', '', on ? info.note || '' : ` ${info.count ?? ''}`))
      this.nameWidths[r.id] = this.textWidth(b)
    }
    if (this.today) this.today.textContent = this.labels.today || ''
  }

  // Where a mountain is in the window, as upright slices from its ridge to its foot: only
  // where its own work raised the ground, not in the gaps between or on another's slopes.
  bodyOf(r) {
    const c = camera(this.view, { ...this.box, foot: this.edge, fold: this.fold }), { left, top } = this.tags.getBoundingClientRect()
    const wide = 0.2, slices = [], end = r.xs[r.xs.length - 1] + 0.6, j = Math.round((r.z - GRID.Z0) / GRID.C)
    for (let x = r.xs[0] - 0.6; x < end; x += wide) {
      const mid = x + wide / 2, own = r.xs.reduce((sum, q) => sum + Math.exp(-((mid - q) ** 2) / (2 * SX * SX)), 0)
      if (own < 0.6) continue
      const a = toScreen(c, x, this.ground[4 * (j * GRID.W + Math.round((mid - GRID.X0) / GRID.C))] || 0, r.z), d = toScreen(c, x + wide, 0, r.z + 0.3)
      slices.push({ left: left + a[0], top: top + a[1], right: left + d[0], bottom: top + d[1] })
    }
    return slices
  }

  textWidth(el) {
    const range = document.createRange()
    range.selectNodeContents(el)
    return range.getBoundingClientRect?.().width || 0
  }

  nameGap() { return this.box.small ? 20 : 24 }

  nameLeft(x, wide) {
    const { box } = this
    return Math.max(box.small ? 6 : box.inset, Math.min(x - wide / 2, box.w - wide - 8))
  }

  // The lit name stands over its summit, and where a higher mountain is behind it, over
  // that one too: lines behind letters cannot be read through. Returns the room it takes.
  placeName(c, columns) {
    const [sx, sy] = toScreen(c, ...this.lit.peak), name = this.tag[this.lit.id]
    this.countWide = this.textWidth(name.lastElementChild)
    const left = this.nameLeft(sx, name.offsetWidth), right = left + name.offsetWidth, foot = sy - this.nameGap()
    let sky = foot
    for (let i = Math.max(0, left / 8 | 0); i <= right / 8 && i < columns.length; i++) sky = Math.min(sky, columns[i] - 2)
    if (!this.labels.nameless) this.liftTo = Math.max(0, Math.min(foot - sky, foot - name.offsetHeight - (this.box.short ? STRIP_TOP : 8)))
    return [left, foot - this.liftTo - name.offsetHeight, right, sy - 14]
  }

  // The frame around the lit mountain: only its four corners are drawn.
  frameAt(c, [x0, x1, z, summit]) {
    const a = toScreen(c, x0, 0, z), d = toScreen(c, x1, 0, z)
    const top = Math.min(toScreen(c, (x0 + x1) / 2, summit, z)[1] - 26, toScreen(c, ...this.shown.peak)[1] - 14)
    return { left: a[0], right: d[0], top, bottom: Math.max(a[1], d[1]) + 14 }
  }

  // Names go up only where there is sky behind them and no other name in the way.
  chooseLabels() {
    const { box } = this, c = camera(this.to, box), open = {}, taken = []
    const columns = new Float32Array(Math.ceil(box.w / 8) + 1).fill(1e4)
    // The plain has lines of its own, and no name stands over those either.
    const [x0, y0] = toScreen(c, PLAIN.from, 0, PLAIN.far + 0.8), [x1, y1] = toScreen(c, PLAIN.to, 0, PLAIN.far + 0.8)
    for (let i = 0; i < columns.length; i++) {
      const t = (i * 8 - x0) / (x1 - x0)
      if (t > 0 && t < 1) columns[i] = mix(y0, y1, t)
    }
    for (let j = 0; j < GRID.H; j += 7) for (let i = 0; i < GRID.W; i += 5) {
      const y = this.ground[4 * (j * GRID.W + i)]
      if (y < 0.15) continue
      const q = toScreen(c, GRID.X0 + i * GRID.C, y, GRID.Z0 + j * GRID.C), b = q[0] / 8 | 0
      if (b >= 0 && b < columns.length && q[1] < columns[b]) columns[b] = q[1]
    }
    // The points taken above can miss the very tip of a sharp summit.
    for (const r of this.land.rows) {
      const q = toScreen(c, ...r.peak), b = q[0] / 8 | 0
      if (b >= 0 && b < columns.length && q[1] < columns[b]) columns[b] = q[1]
    }
    const clear = (a, b, y) => {
      for (let i = Math.max(0, a / 8 | 0); i <= b / 8 && i < columns.length; i++) if (y > columns[i] - 6) return false
      return true
    }
    this.liftTo = 0
    if (this.lit) {
      open[this.lit.id] = true
      taken.push(this.placeName(c, columns))
      // The marks at the corners of the lit mountain are lines too.
      const { left, right, top, bottom } = this.frameAt(c, this.footTo)
      for (const x of [left, right - CORNER]) for (const y of [top, bottom - CORNER]) taken.push([x, y, x + CORNER, y + CORNER])
    }
    // A phone has room for the lit name alone, or for two small ones.
    if (box.small && this.lit) return open
    const most = box.small ? 2 : 4, edge = box.small ? 0 : box.inset
    let n = 0
    for (const r of [...this.land.rows].sort((a, b) => b.xs.length - a.xs.length)) {
      if (r === this.lit || n >= most) continue
      const [x, y] = toScreen(c, ...r.peak), wide = this.nameWidths[r.id] + 11
      const fits = (a, b, from, to) => a >= edge + 10 && b <= box.w - 10 && clear(from, to, y - 4)
        && !taken.some(o => a < o[2] + 8 && b + 8 > o[0] && y - 24 < o[3] + 4 && y + 4 > o[1])
      // After its summit, or before it where something stands in the way.
      const side = fits(x + 4, x + wide, x + 12, x + wide) ? 'after' : fits(x - wide, x - 4, x - wide, x - 12) ? 'before' : null
      if (!side) continue
      taken.push(side === 'after' ? [x + 4, y - 24, x + wide, y] : [x - wide, y - 24, x - 4, y])
      open[r.id] = side
      n++
    }
    return open
  }

  /* ---- frame ---- */
  kick() { this.raf ||= requestAnimationFrame(t => this.frame(t)) }

  frame(now) {
    this.raf = 0
    if (this.dead) return
    // A frame is stamped with when it began, which can be before the choice it draws.
    const k = this.span ? Math.max(0, Math.min(1, (now - this.began) / this.span)) : 1, e = ease(k)
    for (const n of ['x', 'az', 'k']) this.view[n] = mix(this.from[n], this.to[n], e)
    this.foot = this.footTo.map((v, i) => mix(this.footFrom[i], v, e))
    this.lift = mix(this.liftFrom || 0, this.liftTo || 0, e)
    this.edge = mix(this.edgeFrom, this.box.foot, e)
    const age = (now - this.born) / 1700
    const rise = this.still ? 1 : 1 - Math.pow(1 - Math.min(1, Math.max(0, age)), 4)
    this.lead.now[0] += (this.lead.to[0] - this.lead.now[0]) * 0.08
    const c = camera({ ...this.view, az: this.view.az + this.lead.now[0] }, { ...this.box, foot: this.edge, fold: this.fold })
    // Changing mountain: the light leaves one before it lands on the next.
    const same = this.before === this.lit, on = !same && k < 0.4 ? this.before : this.lit
    // With no mountain lit, all of them stand in the same light.
    const sel = !on ? 0 : same ? Math.min(1, Math.max(0, this.still ? 1 : age)) : k < 0.4 ? 1 - k * 2.5 : Math.min(1, Math.max(0, k * 1.6 - 0.6))
    const lit = on || this.shown
    this.renderer.draw({
      camera: c, distance: DIST, rise, sel,
      // Where the land has words standing in front of it, it fades out around them.
      quiet: this.mode === 'bare' ? this.wordBoxes('[data-keep]') : [],
      spots: lit.xs.map(x => [x, lit.z]), solo: this.box.project ? 1 : 0,
      plain: this.mode === 'range' ? { ...PLAIN, every: this.every, left: this.box.small ? -Infinity : this.box.inset } : null,
    })
    if (this.box.project) this.drawPeak(c)
    else if (this.mode === 'range') this.drawRange(c, rise, same ? Math.min(1, rise) : Math.max(0, (k - 0.45) / 0.55))
    if (k < 1 || rise < 0.9995 || Math.abs(this.lead.to[0] - this.lead.now[0]) > 0.0002) this.kick()
    else if (!same) this.before = this.lit
    this.host.dataset.settled = this.raf ? '' : '1'
  }

  drawRange(c, rise, grow) {
    const { box } = this
    const at = (e, x, y, centred = '') => { e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${centred}` }
    const mid = ' translateX(-50%)'
    // Orange means late: a project with nothing late is marked in plain ink.
    const mark = this.labels.rows?.[this.shown.id]?.calm ? 'var(--sc-ink, #eceeef)' : 'var(--sc-late, #ff9a4a)'
    let g = ''
    const line = (a, b, s) => { g += `<path d="M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}" ${s}/>` }
    line(toScreen(c, 0, 0, AXIS_Z), toScreen(c, AXIS, 0, AXIS_Z), 'stroke="var(--sc-top, #fff)" stroke-opacity="var(--sc-axis-o, .28)"')
    const end = toScreen(c, AXIS, 0, AXIS_Z), shown = end[0] > 0 && end[0] < box.w + 4
    // The word is centred under the end of the axis, and stays whole when that end is
    // near the edge of a phone. A month gives way to it where the two would touch.
    const half = this.today.offsetWidth / 2, word = Math.min(end[0], box.w - half - 8)
    // A panel over the right of the picture hides what is under it. A word its edge
    // would cut in two is not drawn at all.
    // It is judged where the picture rests, not where the pointer has leant it, so a
    // word does not come and go as the pointer moves; and it keeps clear of the edge by
    // more than the picture leans, out of the panel's shadow.
    const edge = this.cover ? box.w - this.cover : Infinity
    const rest = this.cover ? camera(this.view, { ...box, fold: this.fold }) : c
    const lean = (x, y, z) => toScreen(rest, x, y, z)[0] - toScreen(c, x, y, z)[0]
    const cut = (left, wide) => left < edge && left + wide > edge - 60
    // Nor one the band beside the panel has come up to.
    const under = this.raised && end[1] + 34 > box.foot - this.raised
    for (const [e, x] of this.axis) {
      const p = toScreen(c, x, 0, AXIS_Z)
      e.style.opacity = !under && p[0] > (box.small ? 14 : Math.max(18, box.inset - 20)) && p[0] < end[0] - 34 && !(shown && p[0] + 22 > word - half) && !cut(p[0] + lean(x, 0, AXIS_Z) - 22, 44) ? 1 : 0
      at(e, p[0], p[1] + 9, mid)
    }
    const gone = under || cut(word + lean(AXIS, 0, AXIS_Z) - half, half * 2)
    if (!gone) g += `<rect x="${end[0] - 2.5}" y="${end[1] - 2.5}" width="5" height="5" fill="var(--sc-ink, #eceeef)"/>`
    this.today.style.opacity = shown && !gone ? 1 : 0
    at(this.today, word, end[1] + 9, mid)

    for (const r of this.land.rows) {
      const on = r === this.lit, dot = !on && !this.open[r.id], b = this.tag[r.id]
      const q = toScreen(c, r.peak[0], r.peak[1] * rise, r.peak[2]), by = this.cover ? lean(r.peak[0], r.peak[1] * rise, r.peak[2]) : 0
      const wide = b.offsetWidth, left = on ? this.nameLeft(q[0], wide) : dot ? q[0] : this.open[r.id] === 'before' ? q[0] - wide - 2 : q[0] + 2
      // A summit's mark goes with its name.
      const lost = cut(left + by, wide) || cut(q[0] + by - 3, 6)
      if ((!box.small || !dot) && !lost) {
        const z = dot ? 3 : 5
        g += `<rect x="${q[0] - z / 2}" y="${q[1] - z / 2}" width="${z}" height="${z}" fill="${on ? mark : 'var(--sc-soft, #d8dcdf)'}" fill-opacity="${dot ? 0.3 : 1}"/>`
      }
      const foot = q[1] - this.nameGap() - this.lift * rise
      // A name that had to go up is tied to its summit by a line.
      const stem = Math.floor(q[0]) + 0.5
      if (on && this.lift > 6 && !lost) line([stem, foot + 2], [stem, q[1] - 8], 'stroke="var(--sc-top, #fff)" stroke-opacity=".5"')
      // The edge of the picture can push a long name aside. Its count stays over the summit.
      if (on) {
        const count = b.lastElementChild, room = Math.max(0, (wide - 17 - this.countWide) / 2)
        count.style.transform = `translateX(${Math.max(-room, Math.min(room, q[0] - left - wide / 2)).toFixed(1)}px)`
      }
      // Brought up by the pointer or the keyboard, a name near the edge stands further in.
      if (dot) b.style.setProperty('--aside', `${Math.max(0, Math.min(q[0] - 12, q[0] + this.nameWidths[r.id] + 20 - box.w)).toFixed(1)}px`)
      at(b, left, on ? foot - b.offsetHeight : q[1] - (dot ? 0 : 24))
      b.style.visibility = (box.small && dot) || this.labels.nameless || lost ? 'hidden' : 'visible'
    }

    if (!this.lit) { this.svg.innerHTML = g; return }
    // A mountain on its own needs no pointing out.
    const alone = this.land.rows.length === 1
    const { left, right, top, bottom } = this.frameAt(c, this.foot)
    if (!alone) for (const [x, s] of [[left, 1], [right, -1]]) for (const [y, v] of [[top, 1], [bottom, -1]]) {
      g += `<path d="M${x},${y + CORNER * v}V${y}H${x + CORNER * s}" fill="none" stroke="var(--sc-top, #fff)" stroke-opacity=".8"/>`
    }
    const from = this.shown.xs[0], to = this.shown.xs[this.shown.xs.length - 1], m = (from + to) / 2, w = (to - from) / 2 * grow + 0.01
    line(toScreen(c, m - w, 0, AXIS_Z), toScreen(c, m + w, 0, AXIS_Z), `stroke="${mark}" stroke-width="2"`)
    this.svg.innerHTML = g
  }

  drawPeak(c) {
    const { box } = this, o = Math.max(0, 1 - this.fold * 3)
    this.svg.style.opacity = o
    if (!o) return
    const pt = x => toScreen(c, x, 0, AXIS_Z), a = pt(0), b = pt(AXIS), clear = box.small || this.fold ? null : this.clearBox()
    // The axis starts after the sentence beside it, never through it.
    const beside = clear && a[1] > clear.top - 12 && a[1] < clear.bottom + 12 ? clear.right + 18 : 0
    const left = box.small ? 16 : Math.max(box.w * 0.47, beside)
    const x0 = Math.max(left, a[0]), x1 = Math.min(box.w + 10, b[0]), y = x => a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    let g = `<path d="M${x0},${y(x0)}L${x1},${y(x1)}" stroke="var(--sc-top, #fff)" stroke-opacity="var(--sc-axis-o, .26)"/>`
    for (const m of this.land.months) {
      const p = pt(m.x)
      if (p[0] > left + 10 && p[0] < box.w - 20) g += `<text x="${p[0]}" y="${p[1] + 22}" fill="var(--sc-mut, #979fa5)" font-size="13" text-anchor="middle">${this.monthName(m.t)}</text>`
    }
    const mark = (d, hot) => {
      const p = pt(this.land.x(d.t)), z = hot ? 9 : 4
      if (p[0] <= left) return
      g += `<rect x="${p[0] - z / 2}" y="${p[1] - z / 2}" width="${z}" height="${z}" fill="${hot ? 'var(--sc-top, #fff)' : d.failed ? 'var(--sc-failed, #f0808d)' : 'var(--sc-late, #ff9a4a)'}"/>`
      if (hot) g += `<text x="${p[0]}" y="${p[1] - 13}" fill="var(--sc-top, #fff)" font-size="14" text-anchor="middle" stroke="var(--sc-bg, #0b0c0e)" stroke-width="4" paint-order="stroke">${d.label}</text>`
    }
    for (const d of this.dots) if (d.id !== this.hot) mark(d, false)
    const hot = this.dots.find(d => d.id === this.hot)
    if (hot) mark(hot, true)
    this.svg.innerHTML = g
  }
}
