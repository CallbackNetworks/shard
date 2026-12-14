import { useEffect, useMemo, useRef, useState } from 'react'
import { countOverdue } from '../../utils/overdue'
import { footprint, RECENCY_DAYS } from './ContourMap'

const MONO = "'JetBrains Mono', 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace"

// Reflectivity, light to heavy. The ends keep the page's own meanings (ADR-0088): the
// lightest echo is the green of done work, the core of a cell with overdue work is the
// red of late.
export const BANDS = [
  { fill: '#1f6f5c', label: 'nearly all done' },
  { fill: '#3fb37f', label: 'some left' },
  { fill: '#d6c94a', label: 'half open' },
  { fill: '#f0902f', label: 'mostly open' },
  { fill: '#f0465a', label: 'overdue' },
]

function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/**
 * Each project as a weather cell. How much ground it covers is how much work it holds;
 * how heavy the echo gets toward its core is how much of that work is still open, and
 * a core in the heaviest band means some of it is overdue. A finished project is a
 * light patch — it is still there, it is just clear weather.
 */
export function scopeOf(W, H) {
  const R = Math.min(H * 0.45, W * 0.34)
  return { cx: W * 0.58, cy: H * 0.5, R }
}

export function cellsOf(projects, W, H) {
  const { cx, cy, R } = scopeOf(W, H)
  const golden = Math.PI * (3 - Math.sqrt(5))
  const cells = projects.filter(p => p.tasks.length > 0)
    .sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name))
    .map((p, i) => {
      const done = p.tasks.filter(t => t.status === 'done').length
      const open = p.tasks.length - done
      const late = countOverdue(p.tasks)
      // Range is time: a project that moved today sits at the centre of the scope, one
      // that has been still for the whole window sits on the outer ring.
      const idle = Math.min(p.lastActive ?? RECENCY_DAYS, RECENCY_DAYS) / RECENCY_DAYS
      const range = (0.12 + 0.76 * idle) * R
      const bearing = i * golden - Math.PI / 2
      return {
        ...p,
        open,
        late,
        progress: done / p.tasks.length,
        sigma: Math.min(R * 0.36, footprint(p.tasks.length) * 0.8),
        // 1 (all done) up to 4 (all open); overdue work lifts the core into the last band.
        peak: late > 0 ? 5 : 1 + (open / p.tasks.length) * 3,
        warmth: Math.min(1, (p.heat || 0) / 12),
        x: cx + Math.cos(bearing) * range,
        y: cy + Math.sin(bearing) * range * 0.86,
      }
    })
  // Cells that land on each other are eased apart, so each can be read and pointed at.
  for (let pass = 0; pass < 60; pass += 1) {
    for (let a = 0; a < cells.length; a += 1) {
      for (let b = a + 1; b < cells.length; b += 1) {
        const A = cells[a], B = cells[b]
        const dx = B.x - A.x, dy = B.y - A.y
        const d = Math.hypot(dx, dy) || 0.01
        const min = (A.sigma + B.sigma) * 1.05
        if (d >= min) continue
        const push = (min - d) / 2
        A.x -= (dx / d) * push; A.y -= (dy / d) * push
        B.x += (dx / d) * push; B.y += (dy / d) * push
      }
    }
  }
  // …and kept whole inside the frame: a cell pushed past the edge was cut flat.
  for (const c of cells) {
    // The ragged edge reaches about 1.9 widths out once the noise stretches it.
    const m = c.sigma * 1.9
    c.x = Math.max(m, Math.min(W - m, c.x))
    c.y = Math.max(m, Math.min(H - m, c.y))
  }
  return cells
}

export function valueAt(cells, x, y) {
  let top = 0
  for (const c of cells) {
    // A ragged edge: the distance is stretched by a slow noise, so no cell is a disc.
    const d = Math.hypot(x - c.x, y - c.y) * (0.78 + 0.5 * noise(x / 38 + c.x, y / 38 - c.y))
    const v = (c.peak + 0.6) * Math.exp(-((d / (c.sigma * 1.25)) ** 1.7))
    if (v > top) top = v
  }
  return top
}

export function levelAt(cells, x, y) {
  const top = valueAt(cells, x, y)
  return top < 0.75 ? 0 : Math.min(BANDS.length, Math.floor(top))
}


// The wind treatment (look="cloud"), after earth.nullschool: the work drawn as a flat
// weather map. The whole surface is one continuous wind-speed field — calm deep blue,
// rising through teal and green to yellow where the wind is strongest — with white
// coastlines and fine streamlines over all of it. Each project is a storm in that
// field: the more of its work is still open, the harder it turns; overdue work drives
// it into the red.
//
// The flow is the curl of a stream function, as procedural weather usually is: that
// keeps it free of sources and sinks, so it only ever turns and slides, and lets the
// pieces simply add. Jet bands and eddies of every size make the background, so a
// project's storm is one eddy among many rather than the only shape on an empty sea.

// Wind speed, calm to violent. The last stop keeps the page's red for overdue.
// Wind speed, calm to violent, in the page's own restraint: slate deepening to dark
// where the air is still, lightening toward white where it is strongest. Hue is spent
// on one thing only, the page's red for overdue (ADR-0088: green already means done).
const WIND_RAMP = [
  [0.0, [20, 27, 35]],
  [0.55, [32, 44, 56]],
  [0.95, [50, 68, 84]],
  [1.35, [80, 104, 122]],
  [1.85, [132, 154, 172]],
  [2.4, [206, 216, 226]],
]
export const WIND_LEGEND = 'linear-gradient(90deg, #141b23, #202c38, #324454, #50687a, #849aac, #ced8e2)'
const LATE = [240, 70, 90]

function windColour(v) {
  let lo = WIND_RAMP[0], hi = WIND_RAMP[WIND_RAMP.length - 1]
  if (v >= hi[0]) return hi[1]
  for (let i = 0; i < WIND_RAMP.length - 1; i++) {
    if (v >= WIND_RAMP[i][0] && v <= WIND_RAMP[i + 1][0]) { lo = WIND_RAMP[i]; hi = WIND_RAMP[i + 1]; break }
  }
  const t = hi[0] === lo[0] ? 0 : Math.max(0, Math.min(1, (v - lo[0]) / (hi[0] - lo[0])))
  return lo[1].map((c, k) => Math.round(c + (hi[1][k] - c) * t))
}

// Each storm's circulation. Which way it turns comes from the project, so a share keeps
// its weather from one visit to the next; how hard it turns is how much of its work is
// still open (peak 1–4), with overdue work driving it into the red.
function stormOf(c, ci) {
  const R = c.sigma * 0.95
  const force = 0.3 + 0.35 * c.peak + (c.late ? 0.9 : 0) + 0.2 * (c.warmth || 0)
  // A storm is not a disc: it is three lobes of the same turning, offset and of
  // different sizes, stretched along a heading of its own — so it comes out lopsided,
  // a comma or a kidney, and differently for every project.
  const turn = hash(ci + 0.3, c.sigma) * Math.PI
  const lobes = [0, 1, 2].map(k => {
    const a = hash(ci, k + 4.2) * Math.PI * 2, r = k === 0 ? 0 : R * (0.35 + 0.35 * hash(k, ci + 1.9))
    return { ox: Math.cos(a) * r, oy: Math.sin(a) * r, w: k === 0 ? 1 : 0.35 + 0.3 * hash(ci + k, 2.2), rr: R * (k === 0 ? 1 : 0.55 + 0.3 * hash(k + 3, ci)) }
  })
  const wsum = lobes.reduce((t, l) => t + l.w, 0)
  // A Gaussian bump in the stream function peaks in speed 0.858·S/R out from the eye.
  return {
    spin: hash(ci, c.sigma) > 0.5 ? 1 : -1, R, S: (force * R) / 0.858 / Math.sqrt(wsum),
    ca: Math.cos(turn), sa: Math.sin(turn), stretch: 1.25 + 0.5 * hash(ci + 6, 1.1), lobes,
  }
}

// Fractal noise: five octaves of the value noise above.
function fbm(x, y) {
  let sum = 0, amp = 0.5, f = 1
  for (let o = 0; o < 5; o++) { sum += amp * noise(x * f, y * f); f *= 2.03; amp *= 0.5 }
  return sum / 0.97
}

// A number from the projects on the page, so each share has its own coastline.
function seedOf(cells) {
  let h = 7
  for (const c of cells) for (let i = 0; i < c.name.length; i++) h = (h * 31 + c.name.charCodeAt(i)) % 9973
  return h
}

// Coarser fractal noise for the stream function: four octaves falling off faster, so
// the small eddies texture the flow without shredding it.
function fbm4(x, y) {
  let sum = 0, amp = 0.5, f = 1
  for (let o = 0; o < 4; o++) { sum += amp * noise(x * f, y * f); f *= 2.1; amp *= 0.42 }
  return sum
}

function streamAt(cells, storms, H, x, y) {
  // Jet bands: alternating streams across the map, gently meandering.
  const LJ = H * 0.75
  let psi = (0.55 * LJ / (2 * Math.PI)) * Math.sin((2 * Math.PI * y) / LJ + 0.7 * Math.sin(x / 260) + 0.4 * noise(x / 400, 3.3))
  // Eddies of every size.
  const wx = x + 60 * noise(x / 300 + 1.7, y / 300), wy = y + 60 * noise(x / 300, y / 300 + 8.1)
  psi += 150 * fbm4(wx / 210, wy / 210)
  // The storms, each with a ragged edge so it frays into the eddies round it.
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], st = storms[i]
    const jag = st.R * 0.45
    const ex = x - c.x + jag * (fbm4(x / 70 + i * 3.1, y / 70) - 0.45), ey = y - c.y + jag * (fbm4(x / 70, y / 70 + i * 3.1) - 0.45)
    for (const l of st.lobes) {
      const qx = ex - l.ox, qy = ey - l.oy
      const u = (qx * st.ca + qy * st.sa) / st.stretch, v = -qx * st.sa + qy * st.ca
      psi += st.spin * st.S * l.w * Math.exp(-(u * u + v * v) / (l.rr * l.rr))
    }
  }
  return psi
}

// The whole flow, computed once on a grid: the painter reads it, and the streamlines
// read it thirty times a second without recomputing a single noise sample.
export function windField(cells, W, H) {
  const storms = cells.map(stormOf)
  const G = 3
  const cols = Math.ceil(W / G) + 3, rows = Math.ceil(H / G) + 3
  const psi = new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) psi[j * cols + i] = streamAt(cells, storms, H, (i - 1) * G, (j - 1) * G)
  const vx = new Float32Array(cols * rows), vy = new Float32Array(cols * rows)
  for (let j = 1; j < rows - 1; j++) {
    for (let i = 1; i < cols - 1; i++) {
      const k = j * cols + i
      vx[k] = (psi[k + cols] - psi[k - cols]) / (2 * G)
      vy[k] = -(psi[k + 1] - psi[k - 1]) / (2 * G)
    }
  }
  const at = (x, y) => {
    const fx = Math.max(1, Math.min(cols - 2.001, x / G + 1)), fy = Math.max(1, Math.min(rows - 2.001, y / G + 1))
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j
    const k = j * cols + i
    const lerp = a => (a[k] * (1 - tx) + a[k + 1] * tx) * (1 - ty) + (a[k + cols] * (1 - tx) + a[k + cols + 1] * tx) * ty
    return [lerp(vx), lerp(vy)]
  }
  return { at }
}

// Coastlines: a fractal field cut at a level, traced by marching squares over a domain
// then drawn through `proj` (identity on the flat map).
function paintCoast(ctx, W, H, seed, proj) {
  const step = 3
  const x0 = 0, y0 = 0
  const cols = Math.ceil(W / step) + 1, rows = Math.ceil(H / step) + 1
  const ox = seed * 0.37, oy = seed * 0.61
  const f = new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = x0 + i * step, y = y0 + j * step
      const wx = x / 170 + ox + 0.8 * fbm(x / 400 + oy, y / 400)
      const wy = y / 170 + oy + 0.8 * fbm(x / 400 - ox, y / 400 + 5.2)
      f[j * cols + i] = fbm(wx, wy)
    }
  }
  const LEVEL = 0.55
  ctx.strokeStyle = 'rgba(236, 242, 250, 0.72)'
  ctx.lineWidth = 0.8
  ctx.beginPath()
  const at = (a, b) => (LEVEL - a) / (b - a)
  const seg = (p, q) => {
    const P = proj(p[0], p[1]), Q = proj(q[0], q[1])
    if (!P[2] || !Q[2]) return
    ctx.moveTo(P[0], P[1]); ctx.lineTo(Q[0], Q[1])
  }
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = f[j * cols + i], b = f[j * cols + i + 1], c = f[(j + 1) * cols + i + 1], d = f[(j + 1) * cols + i]
      const k = (a > LEVEL ? 8 : 0) | (b > LEVEL ? 4 : 0) | (c > LEVEL ? 2 : 0) | (d > LEVEL ? 1 : 0)
      if (k === 0 || k === 15) continue
      const x = x0 + i * step, y = y0 + j * step
      const T = [x + step * at(a, b), y], R = [x + step, y + step * at(b, c)]
      const B = [x + step * at(d, c), y + step], L = [x, y + step * at(a, d)]
      switch (k) {
        case 1: case 14: seg(L, B); break
        case 2: case 13: seg(B, R); break
        case 3: case 12: seg(L, R); break
        case 4: case 11: seg(T, R); break
        case 6: case 9: seg(T, B); break
        case 7: case 8: seg(L, T); break
        case 5: seg(L, T); seg(B, R); break
        case 10: seg(T, R); seg(L, B); break
        default: break
      }
    }
  }
  ctx.stroke()
}

function paintWind(ctx, cells, field, W, H) {
  // The surface: wind speed everywhere, its grain streaked along the flow so fast air
  // shows as bands rather than as a glow.
  const step = 2
  const img = new ImageData(W, H)
  for (let sy = 0; sy < H; sy += step) {
    for (let sx = 0; sx < W; sx += step) {
      const [vx, vy] = field.at(sx + 1, sy + 1)
      const sp = Math.hypot(vx, vy) || 1e-6
      const ux = vx / sp, uy = vy / sp
      const along = ((sx * ux + sy * uy) / 40), across = ((sy * ux - sx * uy) / 6)
      const grain = 0.78 + 0.44 * fbm(along, across)
      let [r, g, b] = windColour(sp * grain)
      // Red is not a wind speed: it marks the storm of a project with overdue work,
      // and nothing else on the map may reach it.
      let late = 0
      for (const c of cells) {
        if (!c.late) continue
        const d2 = ((sx - c.x) ** 2 + (sy - c.y) ** 2) / (c.sigma * c.sigma)
        late = Math.max(late, Math.exp(-d2) * Math.min(1, sp / 1.6))
      }
      if (late > 0.01) { r += (LATE[0] - r) * late; g += (LATE[1] - g) * late; b += (LATE[2] - b) * late }
      for (let dy = 0; dy < step && sy + dy < H; dy++) for (let dx = 0; dx < step && sx + dx < W; dx++) {
        const o = ((sy + dy) * W + sx + dx) * 4
        img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255
      }
    }
  }
  // putImageData ignores the context's transform, so the field goes through a scratch
  // canvas and is drawn scaled like everything else.
  const flat = document.createElement('canvas')
  flat.width = W; flat.height = H
  flat.getContext('2d').putImageData(img, 0, 0)
  ctx.drawImage(flat, 0, 0, W, H)
  // A faint graticule.
  ctx.strokeStyle = 'rgba(220, 232, 246, 0.1)'
  ctx.lineWidth = 0.7
  ctx.beginPath()
  for (let x = 0; x <= W; x += 80) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H) }
  for (let y = 0; y <= H; y += 80) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5) }
  ctx.stroke()
  paintCoast(ctx, W, H, seedOf(cells), (x, y) => [x, y, true])
}

// The map has no frame: it fades out toward every edge, the weather simply going on
// past the part you are shown. A plain ellipse reads as a spotlight, so the falloff is
// frayed by noise — it thins out unevenly, reaching further in some places than others,
// the way weather does. Drawn once into an image and used as the mask of both layers.
const WIND_FADE = 'radial-gradient(ellipse 58% 53% at 56% 50%, #000 42%, transparent 100%)'

export function windFade(W, H, seed = 0) {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
  const ctx = canvas?.getContext?.('2d')
  if (!ctx) return WIND_FADE
  const S = 4, w = Math.ceil(W / S), h = Math.ceil(H / S)
  canvas.width = w; canvas.height = h
  const img = ctx.createImageData(w, h)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = i * S, y = j * S
      const e = Math.hypot((x - W * 0.56) / (W * 0.6), (y - H * 0.5) / (H * 0.56))
      const fray = 0.42 * (fbm(x / 110 + seed, y / 110) - 0.48)
      const t = Math.max(0, Math.min(1, (1.02 - e - fray) / 0.55))
      // …and is gone before the canvas ends, so no side shows as a straight cut.
      const bx = Math.min(1, Math.min(x, W - x) / (W * 0.14)), by = Math.min(1, Math.min(y, H - y) / (H * 0.18))
      const b = bx * by
      const o = (j * w + i) * 4
      img.data[o + 3] = Math.round(255 * t * t * (3 - 2 * t) * b * b * (3 - 2 * b))
    }
  }
  ctx.putImageData(img, 0, 0)
  try {
    return `url(${canvas.toDataURL()})`
  } catch {
    return WIND_FADE
  }
}

// Particles carried by the flow, each leaving a short fading trail — the streamlines.
function useStreamlines(ref, field, W, H, on) {
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!ctx || !on || !field) return undefined
    canvas.width = W; canvas.height = H
    const N = 2400
    const seed = i => [hash(i, 1.7) * W, hash(i, 9.1) * H, Math.floor(hash(i, 4.3) * 60)]
    const ps = Array.from({ length: N }, (_, i) => seed(i))
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const step = () => {
      ctx.globalCompositeOperation = 'destination-in'
      ctx.fillStyle = 'rgba(0,0,0,0.955)'
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = 'rgba(236, 244, 252, 0.5)'
      ctx.lineWidth = 0.7
      ctx.beginPath()
      for (let i = 0; i < N; i++) {
        const p = ps[i]
        const [vx, vy] = field.at(p[0], p[1])
        const nx = p[0] + vx * 1.4, ny = p[1] + vy * 1.4
        ctx.moveTo(p[0], p[1]); ctx.lineTo(nx, ny)
        p[0] = nx; p[1] = ny; p[2] += 1
        if (p[2] > 120 || nx < 0 || ny < 0 || nx > W || ny > H) {
          const n = seed(i * 7 + p[2]); p[0] = n[0]; p[1] = n[1]; p[2] = 0
        }
      }
      ctx.stroke()
    }
    if (still) { for (let k = 0; k < 40; k++) step(); return undefined }
    let raf = 0, last = 0
    // At most thirty steps a second: the drift reads as motion well below a display's rate.
    const loop = t => { if (t - last >= 33) { last = t; step() } raf = requestAnimationFrame(loop) }
    for (let k = 0; k < 30; k++) step()
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [ref, field, W, H, on])
}

export default function RadarMap({ look = 'soft', projects, width = 960, height = 560, onOpen, actions = null, caption = null, extraViews = [], emptyLabel = 'Nothing on the radar yet' }) {
  const W = width, H = height
  const ref = useRef(null)
  const flowRef = useRef(null)
  const [view, setView] = useState('radar')
  const [keyOpen, setKeyOpen] = useState(false)
  const cells = useMemo(() => cellsOf(projects, W, H), [projects, W, H])
  const field = useMemo(() => (look === 'cloud' && cells.length ? windField(cells, W, H) : null), [look, cells, W, H])
  const fade = useMemo(() => (look === 'cloud' ? windFade(W, H, seedOf(cells) % 97) : null), [look, cells, W, H])
  const fadeStyle = fade ? { WebkitMaskImage: fade, maskImage: fade, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' } : null
  const extra = extraViews.find(v => v.key === view)
  useStreamlines(flowRef, field, W, H, look === 'cloud' && !extra && cells.length > 0)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!ctx) return
    const scale = 2
    canvas.width = W * scale; canvas.height = H * scale
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, W, H)
    if (look === 'cloud') {
      paintWind(ctx, cells, field, W, H)
    } else if (look === 'soft') {
      // Weather radar as it is printed: fine returns, translucent, each band a little
      // stronger than the one around it, softened so the steps read as a gradient.
      // Drawn sharp on a scratch canvas and blurred once on the way across: a filter
      // set on the visible context is applied to every one of thousands of fills.
      const scratch = document.createElement('canvas')
      scratch.width = W; scratch.height = H
      const sx = scratch.getContext('2d')
      const step = 3
      for (let y = 0; y < H; y += step) {
        for (let x = 0; x < W; x += step) {
          const v = valueAt(cells, x, y)
          if (v < 0.75) continue
          const level = Math.max(1, Math.min(BANDS.length, Math.floor(v)))
          sx.globalAlpha = Math.min(0.9, 0.16 + 0.15 * v) * (0.7 + 0.3 * hash(x, y))
          sx.fillStyle = BANDS[level - 1].fill
          sx.fillRect(x, y, step, step)
        }
      }
      ctx.filter = 'blur(1.4px)'
      ctx.drawImage(scratch, 0, 0, W, H)
      ctx.filter = 'none'
    } else if (look === 'scope') {
      // A phosphor scope: one colour, the echo drawn as a scatter of returns whose
      // density is its strength. The page's signal amber, nothing else.
      const step = 3
      for (let y = 0; y < H; y += step) {
        for (let x = 0; x < W; x += step) {
          const v = valueAt(cells, x, y)
          if (v < 0.6) continue
          const p = Math.min(1, (v - 0.6) / 4.2)
          if (hash(x * 1.3, y * 0.7) > 0.12 + 0.88 * p) continue
          ctx.globalAlpha = 0.35 + 0.65 * p
          ctx.fillStyle = v >= 5 ? '#f0465a' : '#ffb224'
          ctx.fillRect(x, y, 1.6, 1.6)
        }
      }
    } else {
      // Isolines of reflectivity: the band edges drawn as thin lines, coloured by the
      // stronger side — the terrain's line language with the radar's colour.
      const step = 2
      const cols = Math.ceil(W / step) + 1, rows = Math.ceil(H / step) + 1
      const grid = new Uint8Array(cols * rows)
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) grid[j * cols + i] = levelAt(cells, i * step, j * step)
      ctx.lineWidth = 1
      for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
          const g = grid[j * cols + i]
          const r = grid[j * cols + i + 1], d = grid[(j + 1) * cols + i]
          if (g) { ctx.globalAlpha = 0.05 + 0.03 * g; ctx.fillStyle = BANDS[g - 1].fill; ctx.fillRect(i * step, j * step, step, step) }
          if (g !== r) { const k = Math.max(g, r); ctx.globalAlpha = 0.85; ctx.fillStyle = BANDS[k - 1].fill; ctx.fillRect(i * step + step - 0.5, j * step, 1, step) }
          if (g !== d) { const k = Math.max(g, d); ctx.globalAlpha = 0.85; ctx.fillStyle = BANDS[k - 1].fill; ctx.fillRect(i * step, j * step + step - 0.5, step, 1) }
        }
      }
    }
    ctx.globalAlpha = 1
  }, [cells, field, W, H, view, look])

  const { cx, cy, R } = scopeOf(W, H)
  // Three rings, a month apart: how long since a project last moved.
  const rings = [1 / 3, 2 / 3, 1].map(f => (0.12 + 0.76 * f) * R)
  const far = R * 1.08

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 2, marginBottom: 4, paddingRight: 28 }}>
        {actions && <div style={{ marginRight: 12 }}>{actions}</div>}
        {[['radar', 'Radar'], ...extraViews.map(v => [v.key, v.label])].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            aria-pressed={view === key}
            style={{
              padding: '3px 9px', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', cursor: 'pointer',
              border: '1px solid var(--kt-line)',
              background: view === key ? 'rgba(var(--kt-ink-rgb), 0.14)' : 'transparent',
              color: view === key ? 'var(--kt-ink)' : 'var(--kt-muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {extra ? extra.render() : cells.length === 0 ? (
        <div style={{ padding: '80px 0', color: 'var(--kt-muted)', textAlign: 'center' }}>{emptyLabel}</div>
      ) : (
        <div style={{ position: 'relative' }}>
          <canvas ref={ref} style={{ display: 'block', width: '100%', aspectRatio: `${W} / ${H}`, ...fadeStyle }} aria-hidden="true" />
          {look === 'cloud' && (
            <canvas ref={flowRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', ...fadeStyle }} aria-hidden="true" />
          )}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={cells.map(c => `${c.name}: ${c.open} open of ${c.tasks.length} tasks${c.late ? `, ${c.late} overdue` : ''}`).join('; ')}
            style={{ position: 'absolute', inset: 0, display: 'block', overflow: 'visible' }}
          >
            {/* The scope: range rings and a cross, drawn under the readouts. The wind map has
                its own graticule instead. */}
            {look !== 'cloud' && <>
            <g fill="none" stroke="rgba(var(--kt-ink-rgb), 0.13)" strokeWidth="1">
              {rings.map(r => <ellipse key={r} cx={cx} cy={cy} rx={r} ry={r * 0.86} />)}
              <line x1={cx - far} y1={cy} x2={cx + far} y2={cy} />
              <line x1={cx} y1={cy - far * 0.86} x2={cx} y2={cy + far * 0.86} />
            </g>
            <g fontFamily={MONO} fontSize={9} letterSpacing={1} fill="rgba(var(--kt-ink-rgb), 0.5)">
              <text x={cx + 5} y={cy - 5}>NOW</text>
              {rings.map((r, i) => (
                <text key={r} x={cx + r + 5} y={cy - 5}>{i === 2 ? `${RECENCY_DAYS}D+` : `${Math.round(((i + 1) * RECENCY_DAYS) / 3)}D`}</text>
              ))}
            </g>
            </>}
            {/* The sweep. */}
            {look !== 'cloud' && <g className="kt-radar-sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
              <path d={`M${cx},${cy} L${cx + far},${cy} A${far},${far} 0 0 0 ${cx + far * Math.cos(-0.5)},${cy + far * Math.sin(-0.5)} Z`} fill="var(--share-signal, #ffb224)" opacity="0.06" />
              <line x1={cx} y1={cy} x2={cx + far} y2={cy} stroke="var(--share-signal, #ffb224)" strokeWidth="1" opacity="0.55" />
            </g>}

            {cells.map(c => {
              const name = (c.name.length > 24 ? `${c.name.slice(0, 23)}…` : c.name).toUpperCase()
              const data = `${String(c.open).padStart(2, '0')}/${String(c.tasks.length).padStart(2, '0')} OPEN · ${Math.round(c.progress * 100)}% DONE${c.late ? ` · ${c.late} LATE` : ''}`
              const left = c.x + Math.max(name.length * 7.6, data.length * 6.1) + 30 > W - 4 && c.x > W - c.x
              const dir = left ? -1 : 1
              const lx = c.x + (c.sigma * 0.9 + 14) * dir, ly = c.y - c.sigma * 0.7
              const halo = { paintOrder: 'stroke', stroke: 'var(--kt-bg, #070b10)', strokeWidth: 3 }
              return (
                <g
                  key={c.id}
                  fontFamily={MONO}
                  data-ask={`project:${c.name}`}
                  style={{ cursor: onOpen ? 'pointer' : 'default' }}
                  onClick={() => onOpen?.(c.id)}
                >
                  <circle cx={c.x} cy={c.y} r={c.sigma * 1.1} fill="transparent" />
                  <line x1={c.x} y1={c.y} x2={lx - 4 * dir} y2={ly + 4} stroke="var(--kt-ink)" strokeOpacity="0.6" strokeWidth="1" />
                  <circle cx={c.x} cy={c.y} r="3" fill="none" stroke="var(--kt-ink)" strokeWidth="1.2" />
                  <text x={lx} y={ly} textAnchor={left ? 'end' : 'start'} fontSize={12} fontWeight={700} letterSpacing={0.6} fill="var(--kt-ink)" style={halo}>{name}</text>
                  <text x={lx} y={ly + 14} textAnchor={left ? 'end' : 'start'} fontSize={10} fill="var(--kt-ink)" fillOpacity={0.72} style={halo}>{data}</text>
                </g>
              )
            })}
          </svg>
        </div>
      )}

      <div className={`kt-terrain-key${keyOpen ? ' is-open' : ''}`}>
        <button type="button" className="kt-terrain-key-toggle" aria-expanded={keyOpen} aria-label="How to read this map" onClick={() => setKeyOpen(o => !o)}>?</button>
        <div className="kt-terrain-key-pop">
          {caption && <span>{caption}</span>}
          {look === 'cloud' ? (
            <span style={{ display: 'grid', gap: 6 }}>
              <i style={{ display: 'block', height: 8, background: WIND_LEGEND }} />
              <span style={{ display: 'flex', justifyContent: 'space-between' }}><span>calm</span><span>mostly open</span></span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><i style={{ width: 10, height: 10, background: '#f0465a', display: 'inline-block' }} />overdue work in that storm</span>
              <span>each project is a storm: the more work still open, the harder it turns</span>
              <span>nearer the middle of the map, more recently moved</span>
            </span>
          ) : BANDS.map(b => (
            <span key={b.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <i style={{ width: 10, height: 10, background: b.fill, display: 'inline-block' }} />{b.label}
            </span>
          ))}
          {onOpen && <span>click a cell to open that project</span>}
        </div>
      </div>
    </div>
  )
}
