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


// The precipitation treatment (look="cloud"), after earth.nullschool: a dark ground,
// a field of thin streamlines drifting across all of it, and each project as a soft
// translucent cloud — white where its work is light, blue to violet toward a core
// with much still open, red only where some of it is overdue.
// The ground and its streamlines fade out toward every edge: a weather map has no
// frame, the weather simply goes on past the part you are shown.
const CLOUD_FADE = 'radial-gradient(ellipse 60% 58% at 58% 50%, #000 45%, transparent 100%)'

const CLOUD_RAMP = [
  [0.9, [228, 236, 244]],
  [2.2, [178, 196, 236]],
  [3.4, [128, 140, 230]],
  [4.6, [150, 104, 214]],
  [5.2, [240, 70, 90]],
]
export const CLOUD_LEGEND = 'linear-gradient(90deg, rgba(228,236,244,0.35), #b2c4ec, #808ce6, #9668d6, #f0465a)'

function cloudColour(v) {
  let lo = CLOUD_RAMP[0], hi = CLOUD_RAMP[CLOUD_RAMP.length - 1]
  for (let i = 0; i < CLOUD_RAMP.length - 1; i++) {
    if (v >= CLOUD_RAMP[i][0] && v <= CLOUD_RAMP[i + 1][0]) { lo = CLOUD_RAMP[i]; hi = CLOUD_RAMP[i + 1]; break }
  }
  const t = hi[0] === lo[0] ? 0 : Math.max(0, Math.min(1, (v - lo[0]) / (hi[0] - lo[0])))
  return lo[1].map((c, k) => Math.round(c + (hi[1][k] - c) * t))
}

// Each system's own circulation: which way it turns and the heading of the drift past
// it. One definition, read by both the clouds and the streamlines, so the wind drawn
// over a cloud is the wind that shaped it.
function systemOf(c, ci) {
  const spin = hash(ci, c.sigma) > 0.5 ? 1 : -1
  const head = -0.35 + (hash(c.sigma, ci + 2) - 0.5) * 0.9
  return { spin, dx: Math.cos(head), dy: Math.sin(head), R: c.sigma * 1.2 }
}

// The flow at a point: a slow drift everywhere, turned into each system's circulation
// near it — stronger around a cell that moved lately.
function flowAt(cells, x, y) {
  const a = noise(x / 260, y / 260) * Math.PI * 2.4
  let vx = Math.cos(a) * 0.45 + 0.35, vy = Math.sin(a) * 0.35
  cells.forEach((c, ci) => {
    const { spin, R } = systemOf(c, ci)
    const ex = x - c.x, ey = y - c.y
    const d = Math.hypot(ex, ey) || 1
    const near = Math.exp(-d / (R * 1.6)) * (1 + 0.8 * (c.warmth || 0))
    vx += spin * (-ey / d) * 1.3 * near - (ex / d) * 0.38 * near
    vy += spin * (ex / d) * 1.3 * near - (ey / d) * 0.38 * near
  })
  return [vx, vy]
}

// Fractal noise: five octaves of the value noise above, each half the size and half
// the weight of the one before. One octave gives a blob with a bumpy rim; five give
// the lobes, holes and frayed edges that make a shape read as weather.
function fbm(x, y) {
  let sum = 0, amp = 0.5, f = 1
  for (let o = 0; o < 5; o++) { sum += amp * noise(x * f, y * f); f *= 2.03; amp *= 0.5 }
  return sum / 0.97
}

// A number from the projects on the page, so each share has its own coastline and
// keeps it from one visit to the next.
function seedOf(cells) {
  let h = 7
  for (const c of cells) for (let i = 0; i < c.name.length; i++) h = (h * 31 + c.name.charCodeAt(i)) % 9973
  return h
}

// The land: a fractal field cut at a level, its edge drawn as a coastline. It is
// ground for the weather to sit over, not data — the clouds are what is read.
function paintLand(ctx, W, H, seed) {
  const step = 2
  const cols = Math.ceil(W / step) + 1, rows = Math.ceil(H / step) + 1
  const ox = seed * 0.37, oy = seed * 0.61
  const f = new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * step, y = j * step
      const wx = x / 300 + ox + 0.8 * fbm(x / 520 + oy, y / 520)
      const wy = y / 300 + oy + 0.8 * fbm(x / 520 - ox, y / 520 + 5.2)
      f[j * cols + i] = fbm(wx, wy)
    }
  }
  const LEVEL = 0.53
  // Marching squares: each grid square the level crosses holds one or two segments,
  // their ends placed along the edges by linear interpolation so the coast is smooth.
  // As on a weather map: the coast is a crisp light line and the land is not filled,
  // so it reads as geography without competing with the weather over it.
  ctx.strokeStyle = 'rgba(232, 240, 248, 0.5)'
  ctx.lineWidth = 0.9
  ctx.beginPath()
  const at = (a, b) => (LEVEL - a) / (b - a)
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = f[j * cols + i], b = f[j * cols + i + 1], c = f[(j + 1) * cols + i + 1], d = f[(j + 1) * cols + i]
      const k = (a > LEVEL ? 8 : 0) | (b > LEVEL ? 4 : 0) | (c > LEVEL ? 2 : 0) | (d > LEVEL ? 1 : 0)
      if (k === 0 || k === 15) continue
      const x = i * step, y = j * step
      const T = [x + step * at(a, b), y], R = [x + step, y + step * at(b, c)]
      const B = [x + step * at(d, c), y + step], L = [x, y + step * at(a, d)]
      const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]) }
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

function paintGround(ctx, cells, W, H) {
  // The ground: a lit slate, as on a weather map, with a faint graticule and the coast.
  ctx.fillStyle = 'rgba(78, 108, 120, 0.36)'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(214, 228, 240, 0.07)'
  ctx.lineWidth = 1
  for (let x = 0; x <= W; x += 80) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke() }
  for (let y = 0; y <= H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke() }
  paintLand(ctx, W, H, seedOf(cells))

  // The weather takes its shape from the wind, as real weather does. Each project
  // releases air from its centre and the flow carries it: cloud piles up along the
  // paths. A project with much still open releases a lot for a long time, and the
  // swirl around it plus the drift past it draws a front — a long band curling into a
  // comma at its head. A project mostly done releases little and briefly, which leaves
  // a cluster of small separate cells. Two cells never match, because no two sit in
  // the same flow, and the shape is a consequence of the same field the streamlines
  // draw.
  const G = 3
  const cols = Math.ceil(W / G), rows = Math.ceil(H / G)
  const dens = new Float32Array(cols * rows)
  const tint = new Float32Array(cols * rows)
  const own = new Float32Array(cols * rows)
  const tmp = new Float32Array(cols * rows)
  const blur1 = arr => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      let sum = 0, cnt = 0
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj
        if (ii >= 0 && jj >= 0 && ii < cols && jj < rows) { sum += arr[jj * cols + ii]; cnt++ }
      }
      tmp[j * cols + i] = sum / cnt
    }
    arr.set(tmp)
  }
  cells.forEach((c, ci) => {
    const open = c.open / c.tasks.length
    const { spin, dx: dx0, dy: dy0, R } = systemOf(c, ci)
    const n = Math.round(60 + 160 * open + 1.2 * c.sigma)
    const steps = Math.round(30 + 120 * open)
    own.fill(0)
    for (let k = 0; k < n; k++) {
      let x, y
      if (k % 2 === 0) {
        // Half is fed in along a front trailing upstream; a busier system has a longer one.
        const t = hash(k, ci + 0.5)
        const len = R * (1 + 3.5 * open)
        x = c.x - dx0 * len * t - dy0 * spin * R * 0.9 + (hash(k, 7) - 0.5) * R * 0.5
        y = c.y - dy0 * len * t + dx0 * spin * R * 0.9 + (hash(7, k) - 0.5) * R * 0.5
      } else {
        // The rest is already turning around the centre.
        const a = hash(ci + 3.3, k) * Math.PI * 2, r = R * (0.3 + 0.9 * hash(k, ci + 9))
        x = c.x + Math.cos(a) * r; y = c.y + Math.sin(a) * r
      }
      for (let s = 0; s < steps; s++) {
        const ex = x - c.x, ey = y - c.y
        const d = Math.hypot(ex, ey) || 1
        const near = Math.exp(-d / (R * 1.6))
        // Turning round the centre, drawn slowly inward, and carried by the drift.
        const vx = spin * (-ey / d) * (0.2 + 1.3 * near) - (ex / d) * 0.38 * near + dx0 * 0.55
        const vy = spin * (ex / d) * (0.2 + 1.3 * near) - (ey / d) * 0.38 * near + dy0 * 0.55
        const m = Math.hypot(vx, vy) || 1
        x += (vx / m) * 1.5; y += (vy / m) * 1.5
        const i = Math.floor(x / G), j = Math.floor(y / G)
        if (i >= 0 && j >= 0 && i < cols && j < rows) own[j * cols + i] += 1
      }
    }
    blur1(own)
    let top = 0
    for (let q = 0; q < own.length; q++) if (own[q] > top) top = own[q]
    if (!top) return
    // Normalised per system, on a soft curve, so a small system is still a visible
    // thing and a large one keeps its streaks instead of filling solid.
    for (let q = 0; q < own.length; q++) {
      if (!own[q]) continue
      const v = Math.sqrt(own[q] / top)
      const j = Math.floor(q / cols), i = q % cols
      const near = Math.exp(-Math.hypot(i * G - c.x, j * G - c.y) / (R * 1.3))
      // A finished project is clear weather: its system is there, but thin.
      const vv = v * (0.5 + 0.5 * open)
      if (vv > dens[q]) { dens[q] = vv; tint[q] = (c.peak + 0.6) * near }
    }
  })

  const smooth = t => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k) }
  const scratch = document.createElement('canvas')
  scratch.width = W; scratch.height = H
  const sx = scratch.getContext('2d')
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * G, y = j * G
      const d = dens[j * cols + i]
      // Mottled, as a satellite field is: thicker and thinner patches inside a body.
      const mottle = 0.55 + 0.7 * fbm(x / 26 + 4.4, y / 26 - 2.1)
      let alpha = smooth((d * mottle - 0.12) / 0.55) * 0.92
      let heavy = tint[j * cols + i]
      // Scattered fair-weather cells everywhere else, so the projects' systems are
      // weather among weather and not the only things on the map.
      const belt = smooth(1 - Math.abs((y / H - 0.82 - 0.07 * Math.sin(x / 140)) / 0.1))
      const puff = belt > 0 ? smooth((fbm(x / 11 + 11, y / 11 - 3) - 0.62) / 0.14) * belt * 0.55 : 0
      if (puff > alpha) { alpha = puff; heavy = 0.9 + 1.2 * puff }
      if (alpha < 0.02) continue
      const [r, g, b] = cloudColour(Math.max(0.9, heavy))
      sx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`
      sx.fillRect(x, y, G, G)
    }
  }
  ctx.filter = 'blur(1.2px)'
  ctx.drawImage(scratch, 0, 0, W, H)
  ctx.filter = 'none'
}

// Particles carried by the flow, each leaving a short fading trail — the streamlines.
function useStreamlines(ref, cells, W, H, on) {
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!ctx || !on) return undefined
    // One device pixel per unit: the trails are faint and thin, and this layer is
    // redrawn every frame, so the sharper copy costs a frame rate it does not earn.
    canvas.width = W; canvas.height = H
    const N = 1800
    const seed = i => [hash(i, 1.7) * W, hash(i, 9.1) * H, Math.floor(hash(i, 4.3) * 60)]
    const ps = Array.from({ length: N }, (_, i) => seed(i))
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const step = () => {
      ctx.globalCompositeOperation = 'destination-in'
      ctx.fillStyle = 'rgba(0,0,0,0.95)'
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = 'rgba(226, 236, 246, 0.32)'
      ctx.lineWidth = 0.6
      ctx.beginPath()
      for (let i = 0; i < N; i++) {
        const p = ps[i]
        const [vx, vy] = flowAt(cells, p[0], p[1])
        const nx = p[0] + vx, ny = p[1] + vy
        ctx.moveTo(p[0], p[1]); ctx.lineTo(nx, ny)
        p[0] = nx; p[1] = ny; p[2] += 1
        if (p[2] > 140 || nx < 0 || ny < 0 || nx > W || ny > H) {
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
  }, [ref, cells, W, H, on])
}

export default function RadarMap({ look = 'soft', projects, width = 960, height = 560, onOpen, actions = null, caption = null, extraViews = [], emptyLabel = 'Nothing on the radar yet' }) {
  const W = width, H = height
  const ref = useRef(null)
  const flowRef = useRef(null)
  const [view, setView] = useState('radar')
  const [keyOpen, setKeyOpen] = useState(false)
  const cells = useMemo(() => cellsOf(projects, W, H), [projects, W, H])
  const extra = extraViews.find(v => v.key === view)
  useStreamlines(flowRef, cells, W, H, look === 'cloud' && !extra && cells.length > 0)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!ctx) return
    const scale = 2
    canvas.width = W * scale; canvas.height = H * scale
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, W, H)
    if (look === 'cloud') {
      paintGround(ctx, cells, W, H)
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
  }, [cells, W, H, view, look])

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
          <canvas ref={ref} style={{ display: 'block', width: '100%', aspectRatio: `${W} / ${H}`, ...(look === 'cloud' ? { WebkitMaskImage: CLOUD_FADE, maskImage: CLOUD_FADE } : null) }} aria-hidden="true" />
          {look === 'cloud' && (
            <canvas ref={flowRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', WebkitMaskImage: CLOUD_FADE, maskImage: CLOUD_FADE }} aria-hidden="true" />
          )}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={cells.map(c => `${c.name}: ${c.open} open of ${c.tasks.length} tasks${c.late ? `, ${c.late} overdue` : ''}`).join('; ')}
            style={{ position: 'absolute', inset: 0, display: 'block', overflow: 'visible' }}
          >
            {/* The scope: range rings and a cross, drawn under the readouts. */}
            <g fill="none" stroke={look === 'cloud' ? 'rgba(var(--kt-ink-rgb), 0.08)' : 'rgba(var(--kt-ink-rgb), 0.13)'} strokeWidth="1" strokeDasharray={look === 'cloud' ? '2 5' : undefined}>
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
              <i style={{ display: 'block', height: 8, background: CLOUD_LEGEND }} />
              <span style={{ display: 'flex', justifyContent: 'space-between' }}><span>all done</span><span>mostly open</span><span>overdue</span></span>
              <span>streamlines swirl around a project that moved lately</span>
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
