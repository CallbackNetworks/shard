import { GRID, SUN } from './terrain'

// The land is drawn as slices (ADR-0180): cross-sections a fixed distance apart, each a
// thin line over a face that hides what is behind it, the nearer ones covering the further. A
// lit mesh was drawn here before, and a mountain filmed close showed the grid it was
// made of. A line stays a line at any distance. Plain 2D canvas, no WebGL.

/** Every STEP-th row of the ground is a slice: 0.075 world units apart. */
export const STEP = 6
export const MAX_SPOTS = 48
// Below this the land is the plain: a slice is only as wide as the slope it crosses.
const EPS = 0.03
const MIN_RUN = 24
const GAP = 6
// A slice that rises no higher than this has no slope to show: it would be a flat
// line at the mountain's foot, which says nothing and reads as a contour.
const MIN_TOP = 0.1
const LEVELS = 8
// The plain: the slices run on across the flat ground, fainter than any slope, so that
// lines alone make the surface the mountains stand on. In light on the dark, in ink on paper.
const PLAIN = { dark: 0.08, paper: 0.13 }
// Its lines run at the height where a slope's own line begins, so the two are one line.
const PLAIN_Y = 0.027
// How strong the slopes are while no mountain is lit: between one that is and the rest, or
// the whole range would look chosen.
const EVEN = 0.5
// How far apart two of its lines stand on screen, in CSS pixels, over the nearer half:
// closer, they run together into a grey board.
const PLAIN_GAP = 4

const INK = '236,238,240'
// On paper the same land is drawn in ink (ADR-0187).
const PAPER_INK = '27,29,32'
// The palette says so itself: a scene that keeps the dark (the share page) unsets it.
const onPaper = canvas => getComputedStyle(canvas).getPropertyValue('--sc-paper').trim() === '1'

const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x) }

/** Every how many slices the plain has a line, seen from camera `c` across to `near`. */
export function plainStep(c, near) {
  const y = z => {
    const d = [0, -c.pos[1], z - c.pos[2]], dot = v => d[1] * v[1] + d[2] * v[2]
    return -dot(c.up) / dot(c.f) * c.F
  }
  return Math.max(1, Math.ceil(PLAIN_GAP / ((y(near) - y(near - 4)) / (4 / (STEP * GRID.C)))))
}

/**
 * Cut the baked ground into slices. Pure: the same ground gives the same slices.
 *
 * A run is the part of a slice that stands above the plain; a slice with none is all
 * flat ground, and only the plain is drawn there. `base` is how bright each point of the
 * line is before any selection: facing the sun and out of shadow is bright, and a line
 * thins out as the land flattens, so it has no hard end.
 *
 * @returns {{j:number, z:number, runs:{a:number, n:number, h:Float32Array, base:Float32Array, top:number, spot:Float32Array|null}[]}[]}
 */
export function cutSlices(ground, slope) {
  const { W, H, Z0, C } = GRID
  const slices = []
  for (let j = 2; j <= H - 3; j += STEP) {
    const spans = []
    let a = -1
    for (let i = 2; i <= W - 3; i++) {
      const up = ground[4 * (j * W + i)] > EPS
      if (up && a < 0) a = i
      if ((!up || i === W - 3) && a >= 0) {
        const b = up ? i : i - 1, last = spans[spans.length - 1]
        if (last && a - last[1] <= GAP) last[1] = b
        else spans.push([a, b])
        a = -1
      }
    }
    const runs = []
    for (const [s, e] of spans) {
      if (e - s + 1 < MIN_RUN) continue
      const from = Math.max(2, s - 3), to = Math.min(W - 3, e + 3), n = to - from + 1
      const h = new Float32Array(n), base = new Float32Array(n)
      let top = 0
      for (let i = 0; i < n; i++) {
        const k = j * W + from + i, y = Math.max(0, ground[4 * k]), sx = slope[4 * k], sz = slope[4 * k + 1]
        const facing = (sx * SUN[0] + SUN[1] + sz * SUN[2]) / Math.hypot(sx, 1, sz)
        h[i] = y
        base[i] = (0.16 + 0.64 * ss(0.05, 0.75, facing) * ground[4 * k + 2]) * ss(0.03, 0.16, y)
        if (y > h[top]) top = i
      }
      if (h[top] >= MIN_TOP) runs.push({ a: from, n, h, base, top, spot: null })
    }
    slices.push({ j, n: slices.length, z: Z0 + j * C, runs })
  }
  return slices
}

// The sky the old renderer drew, kept: it is the light the pages were set against.
function paintSky(canvas, width, height, paper) {
  const w = Math.max(1, Math.ceil(width / 2)), h = Math.max(1, Math.ceil(height / 2))
  const small = document.createElement('canvas')
  small.width = w
  small.height = h
  const g = small.getContext('2d'), image = g.createImageData(w, h), d = image.data
  const tone = c => { c = c * (1 + c * 0.35) / (1 + c); c = Math.pow(c, 1 / 2.1); return c + (c * c * (3 - 2 * c) - c) * 0.55 }
  const side = new Float32Array(w)
  for (let x = 0; x < w; x++) side[x] = 1 + 0.7 * (1 - ss(0, 0.75, (x + 0.5) / w))
  let seed = 7
  for (let y = 0; y < h; y++) {
    const t = ss(0.55, 1, 1 - (y + 0.5) / h)
    const r = 0.020 + (0.0018 - 0.020) * t, gr = 0.023 + (0.0022 - 0.023) * t, b = 0.026 + (0.003 - 0.026) * t
    for (let x = 0; x < w; x++) {
      // A little grain, or a gradient this dark breaks into bands.
      seed = (seed * 16807) % 2147483647
      const n = (seed / 2147483647 - 0.5) * 0.016, k = (y * w + x) * 4, s = side[x]
      if (paper) {
        // White where the words stand, a little shade up and to the right.
        // Flat, the page's own ground: paper has no light to fall off.
        d[k] = d[k + 1] = d[k + 2] = 250
        d[k + 3] = 255
        continue
      }
      d[k] = (tone(r * s) + n) * 255
      d[k + 1] = (tone(gr * s) + n) * 255
      d[k + 2] = (tone(b * s) + n) * 255
      d[k + 3] = 255
    }
  }
  g.putImageData(image, 0, 0)
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')
  c.imageSmoothingEnabled = false
  c.drawImage(small, 0, 0, width, height)
}

/** Returns null where there is no 2D canvas; the page then simply has no picture. */
export function createRenderer(canvas) {
  let g = null
  try { g = canvas.getContext('2d') } catch { return null }
  if (!g) return null
  const { W, X0, C } = GRID
  const sky = document.createElement('canvas')
  let skyKey = '', skyFill = null, slices = null, spotKey = ''
  const X = new Float32Array(W), Y = new Float32Array(W), level = new Uint8Array(W), at = new Uint16Array(W)

  const setGround = ([ground, slope]) => { slices = cutSlices(ground, slope); spotKey = '' }

  // How much of each point belongs to the lit mountain: the same sum the ground was
  // raised with, so the light ends where that mountain does.
  const aim = spots => {
    const key = spots.map(s => `${s[0].toFixed(3)}:${s[1].toFixed(3)}`).join(',')
    if (key === spotKey) return
    spotKey = key
    for (const s of slices) for (const r of s.runs) {
      const near = spots.filter(q => Math.abs(q[1] - s.z) < 1.6)
      if (!near.length) { r.spot = null; continue }
      r.spot ||= new Float32Array(r.n)
      const dz = near.map(q => ((s.z - q[1]) / 0.40) ** 2)
      for (let i = 0; i < r.n; i++) {
        const x = X0 + (r.a + i) * C
        let own = 0
        for (let q = 0; q < near.length; q++) own += 0.17 * Math.exp(-(((x - near[q][0]) / 0.36) ** 2 + dz[q]) * 0.5)
        r.spot[i] = ss(0.02, 0.36, own)
      }
    }
  }

  const draw = ({ camera: c, distance = 0, spots = [], sel = 0, rise = 1, solo = 0, quiet = [], plain = null }) => {
    const { width, height } = canvas
    if (!width || !height) return
    const paper = onPaper(canvas), ink = paper ? PAPER_INK : INK
    if (skyKey !== `${width}x${height}${paper}`) {
      skyKey = `${width}x${height}${paper}`
      paintSky(sky, width, height, paper)
      skyFill = g.createPattern(sky, 'no-repeat')
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.drawImage(sky, 0, 0)
    if (!slices || !c) return
    aim(spots.slice(0, MAX_SPOTS))
    const k = width / c.w, [px, py, pz] = c.pos, [fx, fy, fz] = c.f, [rx, ry, rz] = c.r, [ux, uy, uz] = c.up
    const dim = solo ? 0.055 : 0.30
    g.lineWidth = 1.1 * k
    g.lineJoin = 'bevel'
    // Where a point of the plain is on screen, in canvas pixels. Seen straight on, its
    // lines are level, and each is laid on whole pixels: between two rows some would come
    // out heavier than others.
    const straight = Math.abs(rz) < 0.004, oy = PLAIN_Y * rise - py
    const flat = (x, z) => {
      const dx = x - px, dz = z - pz, q = dx * fx + oy * fy + dz * fz
      const y = (c.cy - (dx * ux + oy * uy + dz * uz) / q * c.F) * k
      return [(c.cx + (dx * rx + oy * ry + dz * rz) / q * c.F) * k, straight ? Math.floor(y) + 0.5 : y]
    }
    let sheet = null
    const thin = z => (paper ? PLAIN.paper : PLAIN.dark) * ss(plain.far, plain.far + 3, z) * rise
    // The time axis is the plain's front edge: no other line stands right behind it.
    const front = plain ? plain.near - STEP * C * plain.every * 0.7 : 0
    // One line of the plain, from the left edge to the right, broken where the land rises.
    const lay = s => {
      const v = plain && s.n % plain.every === 0 && s.z <= front ? thin(s.z) : 0
      if (v <= 0.002) return false
      // Each line fades out at its own two ends, so the plain has no edge, and starts
      // clear of the menu on the left, whose words stand over the picture.
      sheet = g.createLinearGradient(Math.max(flat(plain.from, s.z)[0], plain.left * k), 0, flat(plain.to, s.z)[0], 0)
      for (const [t, o] of [[0, 0], [0.16, 1], [0.84, 1], [1, 0]]) sheet.addColorStop(t, `rgba(${ink},${o})`)
      g.globalAlpha = v
      g.strokeStyle = sheet
      g.beginPath()
      let x = plain.from
      for (const r of s.runs) {
        const a = X0 + r.a * C, b = a + (r.n - 1) * C
        if (a > x) { g.moveTo(...flat(x, s.z)); g.lineTo(...flat(a, s.z)) }
        x = Math.max(x, b)
      }
      if (x < plain.to) { g.moveTo(...flat(x, s.z)); g.lineTo(...flat(plain.to, s.z)) }
      g.stroke()
      g.globalAlpha = 1
      return true
    }
    for (const s of slices) {
      const laid = lay(s)
      const dz = s.z - pz, fz0 = dz * fz, rz0 = dz * rz, uz0 = dz * uz
      for (const r of s.runs) {
        const n = r.n
        const reach = (X0 + (r.a + n / 2) * C - px) * fx - py * fy + fz0
        // Ground far behind what is being looked at sinks into the sky.
        const air = Math.exp(-Math.pow(Math.max(reach - distance - 3, 0) * 0.06, 1.5))
        // From far away the points of a slice stand closer than a pixel or two: every
        // `stride`-th is enough, and the last one always, so the line still reaches its end.
        const stride = Math.max(1, Math.round(2 * reach / (C * c.F)))
        let m = 0, top = 1e9, left = 1e9, right = -1e9
        for (let i = 0; i < n; i = i === n - 1 ? n : Math.min(n - 1, i + stride)) {
          const dx = X0 + (r.a + i) * C - px, dy = r.h[i] * rise - py, q = dx * fx + dy * fy + fz0
          const x = (c.cx + (dx * rx + dy * ry + rz0) / q * c.F) * k, y = (c.cy - (dx * ux + dy * uy + uz0) / q * c.F) * k
          X[m] = x
          Y[m] = y
          at[m++] = i
          if (y < top) top = y
          if (x < left) left = x
          if (x > right) right = x
        }
        if (right < -20 || left > width + 20 || top > height + 20) continue
        // Where the slice meets the plain, under its two ends.
        const foot = i => {
          const dx = X0 + (r.a + i) * C - px, q = dx * fx - py * fy + fz0
          return [(c.cx + (dx * rx - py * ry + rz0) / q * c.F) * k, (c.cy - (dx * ux - py * uy + uz0) / q * c.F) * k]
        }
        const f0 = foot(0), f1 = foot(n - 1), bottom = Math.max(f0[1], f1[1])
        if (bottom < -20) continue
        const weigh = i => {
          const lit = r.spot ? r.spot[i] : 0, up = ss(0.03, 0.30, r.h[i]), rest = 1 + (dim - 1) * up, even = 1 + (EVEN - 1) * up
          return even + (rest + (1.34 - rest) * lit - even) * sel
        }
        g.beginPath()
        g.moveTo(f0[0], f0[1])
        for (let i = 0; i < m; i++) g.lineTo(X[i], Y[i])
        g.lineTo(f1[0], f1[1])
        g.closePath()
        // The face only hides what stands behind it. It takes no light of its own: filled,
        // flat or fading, a stack of faces read as boards (ADR-0187).
        g.fillStyle = skyFill
        g.fill()
        let most = 0
        for (let i = 0; i < m; i++) {
          // Where the land stands its line is always drawn, at the faintest level if no
          // brighter: with no face under it, a line that drops in and out of the lowest
          // level is a row of dashes on the slopes that face away.
          const v = Math.max(
            r.h[at[i]] > 0.03 ? 1 : 0,
            Math.min(LEVELS - 1, Math.floor(Math.min(1, r.base[at[i]] * weigh(at[i]) * air) * LEVELS)),
          )
          level[i] = v
          if (v > most) most = v
        }
        // The line of the plain goes on up to where the slope's own line begins.
        if (laid) {
          g.beginPath()
          for (let i = 0, open = false; i < m - 1; i++) {
            open = !level[i] && !level[i + 1] ? (open || g.moveTo(X[i], Y[i]), g.lineTo(X[i + 1], Y[i + 1]), true) : false
          }
          g.globalAlpha = thin(s.z)
          g.strokeStyle = sheet
          g.stroke()
          g.globalAlpha = 1
        }
        for (let l = 1; l <= most; l++) {
          let open = false, any = false
          g.beginPath()
          for (let i = 0; i < m - 1; i++) {
            if (Math.max(level[i], level[i + 1]) === l) {
              if (!open) g.moveTo(X[i], Y[i])
              g.lineTo(X[i + 1], Y[i + 1])
              open = any = true
            } else open = false
          }
          if (any) {
            // Ink on white reads weaker than light on black at the same strength.
            const a = l / (LEVELS - 1)
            g.strokeStyle = `rgba(${ink},${(paper ? 0.14 + 0.86 * Math.pow(a, 0.6) : 0.1 + 0.9 * a).toFixed(3)})`
            g.stroke()
          }
        }
      }
    }
    // Words stand in front of the sky alone. Around each `quiet` box (CSS pixels) the
    // land is covered by the sky again, in rings, so it fades out instead of being cut.
    g.fillStyle = skyFill
    g.globalAlpha = 0.45
    for (const q of quiet) for (let n = 0; n < 8; n++) {
      const pad = (18 + n * 5) * k
      g.fillRect(q.left * k - pad, q.top * k - pad, (q.right - q.left) * k + 2 * pad, (q.bottom - q.top) * k + 2 * pad)
    }
    g.globalAlpha = 1
  }

  const destroy = () => { slices = null }

  return { setGround, draw, destroy }
}
