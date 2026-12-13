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


// The globe treatment (look="cloud"), after earth.nullschool's wind view: the work is
// a planet's weather, seen as a sphere floating on the dark. The whole surface is one
// continuous field — calm water deep blue, rising through teal and green to yellow
// where the wind is strongest — with white coastlines and fine streamlines over all
// of it. Each project is a storm in that field: the more of its work is still open,
// the harder it turns and the brighter its swirl; overdue work burns red at the eye.

// The flat field (the same W×H plane the other treatments draw on) is wrapped onto the
// front of a sphere: x spans LON radians of longitude, y LAT radians of latitude, seen
// from slightly above the equator.
const LON = 2.5, LAT = 1.9, LAT0 = 0.22
const SIN0 = Math.sin(LAT0), COS0 = Math.cos(LAT0)

export function globeOf(W, H) {
  const { cx, cy } = scopeOf(W, H)
  return { gx: cx, gy: cy, gr: Math.min(H * 0.45, W * 0.34) }
}

// Field point → screen point, and whether it faces us.
function projector(W, H) {
  const { gx, gy, gr } = globeOf(W, H)
  return (x, y) => {
    const lon = (x / W - 0.5) * LON, lat = (0.5 - y / H) * LAT
    const cl = Math.cos(lat)
    const X = cl * Math.sin(lon)
    const Y = COS0 * Math.sin(lat) - SIN0 * cl * Math.cos(lon)
    const Z = SIN0 * Math.sin(lat) + COS0 * cl * Math.cos(lon)
    return [gx + gr * X, gy - gr * Y, Z > 0, Z]
  }
}

// Screen point on the disc → field point (the inverse orthographic projection).
function unprojector(W, H) {
  const { gx, gy, gr } = globeOf(W, H)
  return (sx, sy) => {
    const X = (sx - gx) / gr, Y = (gy - sy) / gr
    const rho = Math.hypot(X, Y)
    if (rho > 1) return null
    if (rho < 1e-6) return [W / 2, H / 2 - (LAT0 / LAT) * H, 1]
    const c = Math.asin(rho), sc = Math.sin(c), cc = Math.cos(c)
    const lat = Math.asin(cc * SIN0 + (Y * sc * COS0) / rho)
    const lon = Math.atan2(X * sc, rho * cc * COS0 - Y * sc * SIN0)
    return [(lon / LON + 0.5) * W, (0.5 - lat / LAT) * H, cc]
  }
}

// Wind speed, calm to violent. The last stop keeps the page's red for overdue.
const WIND_RAMP = [
  [0.0, [22, 30, 120]],
  [0.55, [34, 58, 170]],
  [0.95, [30, 110, 150]],
  [1.35, [46, 160, 92]],
  [1.85, [130, 210, 60]],
  [2.4, [236, 222, 70]],
  [3.0, [240, 70, 90]],
]
export const WIND_LEGEND = 'linear-gradient(90deg, #161e78, #223aaa, #1e6e96, #2ea05c, #82d23c, #ecde46, #f0465a)'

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
// still open (peak 1–4), with overdue (peak 5) driving it into the red.
function stormOf(c, ci) {
  return {
    spin: hash(ci, c.sigma) > 0.5 ? 1 : -1,
    R: c.sigma * 0.85,
    force: 0.1 + 0.3 * c.peak + (c.late ? 0.9 : 0) + 0.2 * (c.warmth || 0),
  }
}

// The flow at a field point: a slow drift everywhere, wound into each storm near it.
function flowAt(cells, x, y) {
  const a = noise(x / 240, y / 240) * Math.PI * 2.4
  const g = 0.35 + 0.5 * noise(x / 120 + 7, y / 120 - 3)
  let vx = Math.cos(a) * g + 0.18, vy = Math.sin(a) * g
  cells.forEach((c, ci) => {
    const { spin, R, force } = stormOf(c, ci)
    const ex = x - c.x, ey = y - c.y
    const d = Math.hypot(ex, ey) || 1
    // Strongest in a ring around a calm eye, as a storm's wind is.
    const ring = (d / R) * Math.exp(1 - d / R) * force
    vx += spin * (-ey / d) * ring - (ex / d) * 0.25 * ring
    vy += spin * (ex / d) * ring - (ey / d) * 0.25 * ring
  })
  return [vx, vy]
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

// Coastlines: a fractal field cut at a level, traced by marching squares over a domain
// a little wider than the plane (the sphere's face reaches past it), then projected.
function paintCoast(ctx, W, H, seed, proj) {
  const step = 3
  const x0 = -0.2 * W, y0 = -0.2 * H
  const cols = Math.ceil((1.4 * W) / step) + 1, rows = Math.ceil((1.4 * H) / step) + 1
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

function paintGlobe(ctx, cells, W, H) {
  const { gx, gy, gr } = globeOf(W, H)
  const proj = projector(W, H), unproj = unprojector(W, H)
  // The surface: wind speed everywhere, with a fine grain so the field reads as
  // measured, not as a gradient.
  const step = 2
  const img = ctx.createImageData(W, H)
  for (let sy = Math.max(0, Math.floor(gy - gr)); sy < Math.min(H, gy + gr); sy += step) {
    for (let sx = Math.max(0, Math.floor(gx - gr)); sx < Math.min(W, gx + gr); sx += step) {
      const p = unproj(sx + 1, sy + 1)
      if (!p) continue
      const [vx, vy] = flowAt(cells, p[0], p[1])
      // Streaked along the wind, as a measured field is: the grain is stretched in the
      // direction of the flow, so fast air shows as bands rather than as a glow.
      const sp = Math.hypot(vx, vy) || 1
      const ux = vx / sp, uy = vy / sp
      const along = (p[0] * ux + p[1] * uy) / 40, across = (p[1] * ux - p[0] * uy) / 6
      const grain = 0.7 + 0.6 * fbm(along, across)
      const [r, g, b] = windColour(sp * grain)
      // Darkened a little toward the limb, so it reads as a ball.
      const shade = 0.62 + 0.38 * Math.sqrt(p[2])
      for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) {
        const X = sx + dx, Y = sy + dy
        if (X >= W || Y >= H || Math.hypot(X - gx, Y - gy) > gr) continue
        const o = (Y * W + X) * 4
        img.data[o] = r * shade; img.data[o + 1] = g * shade; img.data[o + 2] = b * shade; img.data[o + 3] = 255
      }
    }
  }
  // putImageData ignores the context's transform, so the field goes through a scratch
  // canvas and is drawn scaled like everything else.
  const flat = document.createElement('canvas')
  flat.width = W; flat.height = H
  flat.getContext('2d').putImageData(img, 0, 0)
  ctx.drawImage(flat, 0, 0, W, H)

  // The graticule, every fifteen degrees.
  ctx.strokeStyle = 'rgba(220, 232, 246, 0.14)'
  ctx.lineWidth = 0.7
  ctx.beginPath()
  const deg = Math.PI / 180
  const line = pts => {
    let pen = false
    for (const [lon, lat] of pts) {
      const cl = Math.cos(lat)
      const X = cl * Math.sin(lon), Y = COS0 * Math.sin(lat) - SIN0 * cl * Math.cos(lon)
      const Z = SIN0 * Math.sin(lat) + COS0 * cl * Math.cos(lon)
      if (Z <= 0) { pen = false; continue }
      const px = gx + gr * X, py = gy - gr * Y
      if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py)
      pen = true
    }
  }
  for (let lon = -90; lon <= 90; lon += 15) line(Array.from({ length: 61 }, (_, k) => [lon * deg, (-90 + k * 3) * deg]))
  for (let lat = -75; lat <= 75; lat += 15) line(Array.from({ length: 61 }, (_, k) => [(-90 + k * 3) * deg, lat * deg]))
  ctx.stroke()

  paintCoast(ctx, W, H, seedOf(cells), proj)

  // The limb: a thin light rim and a faint atmosphere just outside it.
  const glow = ctx.createRadialGradient(gx, gy, gr * 0.98, gx, gy, gr * 1.06)
  glow.addColorStop(0, 'rgba(120, 170, 255, 0.22)')
  glow.addColorStop(1, 'rgba(120, 170, 255, 0)')
  ctx.fillStyle = glow
  ctx.beginPath(); ctx.arc(gx, gy, gr * 1.06, 0, Math.PI * 2); ctx.arc(gx, gy, gr, 0, Math.PI * 2, true); ctx.fill()
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.35)'
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.stroke()
}

// Particles carried by the flow across the field, drawn where they fall on the sphere,
// each leaving a short fading trail — the streamlines.
function useStreamlines(ref, cells, W, H, on) {
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!ctx || !on) return undefined
    canvas.width = W; canvas.height = H
    const proj = projector(W, H)
    const N = 2400
    // Seeded over the part of the field the sphere's face shows, which is wider than
    // the plane.
    const seed = i => [(hash(i, 1.7) * 1.4 - 0.2) * W, (hash(i, 9.1) * 1.4 - 0.2) * H, Math.floor(hash(i, 4.3) * 60)]
    const ps = Array.from({ length: N }, (_, i) => seed(i))
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const step = () => {
      ctx.globalCompositeOperation = 'destination-in'
      ctx.fillStyle = 'rgba(0,0,0,0.955)'
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = 'rgba(236, 244, 252, 0.8)'
      ctx.lineWidth = 0.7
      ctx.beginPath()
      for (let i = 0; i < N; i++) {
        const p = ps[i]
        const [vx, vy] = flowAt(cells, p[0], p[1])
        const nx = p[0] + vx * 1.4, ny = p[1] + vy * 1.4
        const A = proj(p[0], p[1]), B = proj(nx, ny)
        if (A[2] && B[2]) { ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]) }
        p[0] = nx; p[1] = ny; p[2] += 1
        if (p[2] > 120 || !B[2]) {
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
      paintGlobe(ctx, cells, W, H)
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
  const place = projector(W, H)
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
          <canvas ref={ref} style={{ display: 'block', width: '100%', aspectRatio: `${W} / ${H}`, }} aria-hidden="true" />
          {look === 'cloud' && (
            <canvas ref={flowRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true" />
          )}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={cells.map(c => `${c.name}: ${c.open} open of ${c.tasks.length} tasks${c.late ? `, ${c.late} overdue` : ''}`).join('; ')}
            style={{ position: 'absolute', inset: 0, display: 'block', overflow: 'visible' }}
          >
            {/* The scope: range rings and a cross, drawn under the readouts. The globe has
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

            {cells.map(raw => {
              // On the globe a project sits where its storm was wrapped onto the sphere.
              const at = look === 'cloud' ? place(raw.x, raw.y) : [raw.x, raw.y]
              const c = { ...raw, x: at[0], y: at[1] }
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
              <span style={{ display: 'flex', justifyContent: 'space-between' }}><span>calm</span><span>mostly open</span><span>overdue</span></span>
              <span>each project is a storm: the more work still open, the harder it turns</span>
              <span>nearer the middle of the globe, more recently moved</span>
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
