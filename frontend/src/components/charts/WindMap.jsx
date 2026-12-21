import { useEffect, useMemo, useRef, useState } from 'react'
import { countOverdue } from '../../utils/overdue'
import { footprint, RECENCY_DAYS } from './ContourMap'
import { useShareT } from '../share/shareLang'
import { fadeAt, gridAt, hash, runFlow } from './windFlow'
import useStillMotion from '../../hooks/useStillMotion'

const MONO = "'JetBrains Mono', 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace"

function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

// The same value noise on an integer hash: no trigonometry, for the surface's grain,
// which is sampled millions of times and needs no particular pattern.
function ihash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function grainNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const a = ihash(xi, yi), b = ihash(xi + 1, yi), c = ihash(xi, yi + 1), d = ihash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/**
 * Each project as a storm. How much ground it covers is how much work it holds;
 * how heavy the echo gets toward its core is how much of that work is still open, and
 * a core in the heaviest band means some of it is overdue. A finished project is a
 * light patch — it is still there, it is just clear weather.
 */
export function scopeOf(W, H) {
  const R = Math.min(H * 0.45, W * 0.34)
  return { cx: W * 0.58, cy: H * 0.5, R }
}

// `size` scales every storm, `spread` (0–1) keeps even freshly active projects off the
// centre so a few storms fill the frame, `edge` is how many widths of a storm must stay
// inside the frame (a bled map can let the weather run past it; only the labels must not).
export function cellsOf(projects, W, H, { size = 1, spread = 0, edge = 1.9 } = {}) {
  const { cx, cy, R } = scopeOf(W, H)
  const golden = Math.PI * (3 - Math.sqrt(5))
  const busiest = Math.max(1, ...projects.map(p => p.tasks.filter(t => t.status !== 'done' && t.status !== 'failed').length))
  const cells = projects.filter(p => p.tasks.length > 0)
    .sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name))
    .map((p, i) => {
      const done = p.tasks.filter(t => t.status === 'done').length
      const failed = p.tasks.filter(t => t.status === 'failed').length
      const open = p.tasks.length - done - failed
      const late = countOverdue(p.tasks)
      // Range is time: a project that moved today sits at the centre of the scope, one
      // that has been still for the whole window sits on the outer ring.
      const idle = Math.min(p.lastActive ?? RECENCY_DAYS, RECENCY_DAYS) / RECENCY_DAYS
      const lo = 0.12 + 0.43 * spread
      const range = (lo + (0.88 - lo) * idle) * R * (1 + 0.3 * spread)
      const bearing = i * golden - Math.PI / 2
      return {
        ...p,
        open,
        late,
        failed,
        progress: done / p.tasks.length,
        sigma: Math.min(R * 0.36, footprint(p.tasks.length) * 0.8) * size,
        // How much work is still open, against the busiest project on the map: 1 (none)
        // up to 4. A count, not a share — a project that has barely begun is not the
        // page's biggest worry because most of its few tasks are open. Overdue or failed
        // work lifts the core into the last band.
        peak: late + failed > 0 ? 5 : 1 + Math.sqrt(open / busiest) * 3,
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
    const m = c.sigma * edge
    c.x = Math.max(m, Math.min(W - m, c.x))
    c.y = Math.max(m, Math.min(H - m, c.y))
  }
  return cells
}

// After earth.nullschool: the work drawn as a flat
// weather map. The whole surface is one continuous wind-speed field — calm deep blue,
// rising through teal and green to yellow where the wind is strongest — with white
// coastlines and fine streamlines over all of it. Each project is a storm in that
// field: the more of its work is still open, the harder it turns, and overdue or failed
// work turns it harder still. The map draws no mark for failure: the headline and the
// storm's own label already say it, and a colour laid over the weather only fought it.
//
// The flow is the curl of a stream function, as procedural weather usually is: that
// keeps it free of sources and sinks, so it only ever turns and slides, and lets the
// pieces simply add. Jet bands and eddies of every size make the background, so a
// project's storm is one eddy among many rather than the only shape on an empty sea.

// Wind speed, calm to violent, in the page's own restraint: slate deepening to dark
// where the air is still, lightening toward a pale grey where it is strongest (the painter stops at SURFACE_MAX). No hue: the
// map spends none (ADR-0088 gives colours to the state machine).
const WIND_RAMP = [
  [0.0, [20, 27, 35]],
  [0.55, [32, 44, 56]],
  [0.95, [50, 68, 84]],
  [1.35, [80, 104, 122]],
  [1.85, [132, 154, 172]],
  [2.4, [206, 216, 226]],
]
export const WIND_LEGEND = 'linear-gradient(90deg, #141b23, #202c38, #324454, #50687a, #607789)'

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
// still open (peak 1–4), with overdue or failed work driving it harder.
function stormOf(c, ci) {
  const R = c.sigma * 0.95
  const force = 0.3 + 0.35 * c.peak + (c.late || c.failed ? 0.9 : 0) + 0.2 * (c.warmth || 0)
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

function streamAt(cells, storms, H, x, y, eddy = 1) {
  // Jet bands: alternating streams across the map, gently meandering.
  const LJ = H * 0.75
  let psi = (0.55 * LJ / (2 * Math.PI)) * Math.sin((2 * Math.PI * y) / LJ + 0.7 * Math.sin(x / 260) + 0.4 * noise(x / 400, 3.3))
  // Eddies of every size.
  // `eddy` scales them: larger and as fast, so the background reads as broad air
  // rather than fine grain.
  const E = eddy
  const wx = x + 60 * E * noise(x / (300 * E) + 1.7, y / (300 * E)), wy = y + 60 * E * noise(x / (300 * E), y / (300 * E) + 8.1)
  psi += 150 * E * fbm4(wx / (210 * E), wy / (210 * E))
  // Scaled up, the broad currents keep the original fine eddies riding on them, so the
  // flow is large without going coarse.
  if (E > 1) psi += 85 * fbm4(wx / 190 + 4.4, wy / 190 - 2.6) + 14 * fbm4(wx / 80 - 7.1, wy / 80 + 1.3)
  // The storms, each with a ragged edge so it frays into the eddies round it.
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], st = storms[i]
    // Past ~7.5R every lobe is below e^-12 (offset 0.7R, stretch 1.75, ragged edge
    // 0.25R): skipping it changes nothing visible and spares the bled margin the
    // two noise fields that are most of a sample's cost.
    if ((x - c.x) ** 2 + (y - c.y) ** 2 > (st.R * 7.5) ** 2) continue
    const jag = st.R * 0.45
    const ex = x - c.x + jag * (fbm4(x / 120 + i * 3.1, y / 120) - 0.45), ey = y - c.y + jag * (fbm4(x / 120, y / 120 + i * 3.1) - 0.45)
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
// `x0`/`y0` place the drawn area in the frame's own coordinates, so a bled field is
// the same weather as the unbled one inside the frame, carried on past it.
export function windField(cells, W, H, G = 3, jetH = H, x0 = 0, y0 = 0, eddy = 1) {
  const storms = cells.map(stormOf)
  const cols = Math.ceil(W / G) + 3, rows = Math.ceil(H / G) + 3
  const psi = new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) psi[j * cols + i] = streamAt(cells, storms, jetH, x0 + (i - 1) * G, y0 + (j - 1) * G, eddy)
  const vx = new Float32Array(cols * rows), vy = new Float32Array(cols * rows)
  for (let j = 1; j < rows - 1; j++) {
    for (let i = 1; i < cols - 1; i++) {
      const k = j * cols + i
      vx[k] = (psi[k + cols] - psi[k - cols]) / (2 * G)
      vy[k] = -(psi[k + 1] - psi[k - 1]) / (2 * G)
    }
  }
  const grid = { vx, vy, cols, rows, G }
  return { ...grid, at: gridAt(grid) }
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

// Where the surface stops brightening, and how far the grain swings either side of it.
const SURFACE_MAX = 1.5, GRAIN = 0.75

function windPainter(cells, field, W, H, step) {
  // The surface: wind speed everywhere, its grain streaked along the flow so fast air
  // shows as streaks rather than as a glow.
  // One sample per `step` units. The grain is streaks a few units across, so the
  // finished surface needs every unit: sampled more coarsely and drawn back up it
  // turns to blocks. That is millions of samples on the cover, so the painter works a
  // few rows at a time and the page never stops for it.
  const iw = Math.ceil(W / step), ih = Math.ceil(H / step)
  const img = new ImageData(iw, ih)
  // The ramp looked up from a table rather than interpolated per sample.
  const LUT_MAX = 2.6, LUT_N = 1024
  const lut = new Uint8ClampedArray(LUT_N * 3)
  // The ramp stops short of white: a storm's core is the brightest grey on the map,
  // never a glow, and its strength shows in the grain rather than in how much it shines.
  for (let k = 0; k < LUT_N; k++) lut.set(windColour(Math.min((k / (LUT_N - 1)) * LUT_MAX, SURFACE_MAX)), k * 3)
  let row = 0
  const paintRow = () => {
    const sy = row * step
    for (let sx = 0; sx < W; sx += step) {
      const [vx, vy] = field.at(sx + 1, sy + 1)
      const sp = Math.hypot(vx, vy) || 1e-6
      const ux = vx / sp, uy = vy / sp
      const along = ((sx * ux + sy * uy) / 70), across = ((sy * ux - sx * uy) / 7)
      // Three octaves: the finer ones fall under a pixel and only add aliasing.
      // A wide swing, so fast air reads as streaked texture, not a smooth wash.
      const grain = 1 - GRAIN / 2 + GRAIN * ((grainNoise(along, across) * 0.5 + grainNoise(along * 2.03, across * 2.03) * 0.25 + grainNoise(along * 4.12, across * 4.12) * 0.125) / 0.875)
      const li = Math.min(LUT_N - 1, Math.round((sp * grain / LUT_MAX) * (LUT_N - 1))) * 3
      const r = lut[li], g = lut[li + 1], b = lut[li + 2]
      const o = (row * iw + sx / step) * 4
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255
    }
    row += 1
  }
  return {
    done: () => row >= ih,
    run(ms) {
      const t0 = performance.now()
      while (row < ih && performance.now() - t0 < ms) paintRow()
    },
    // putImageData ignores the context's transform, so the surface goes through a
    // scratch canvas and is drawn scaled like everything else.
    draw(ctx) {
      const flat = document.createElement('canvas')
      flat.width = iw; flat.height = ih
      flat.getContext('2d').putImageData(img, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(flat, 0, 0, iw * step, ih * step)
    },
  }
}

// What sits on the surface and does not change with it: a faint graticule and the coast.
function paintOverlay(ctx, cells, W, H) {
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
// the way weather does. Computed once as a grid of opacities that both layers apply
// themselves: a CSS mask over a canvas that changes every frame makes the browser
// re-mask the whole layer every frame, which was most of the map's cost.
function fadeGrid(EW, EH, S, alpha) {
  const w = Math.ceil(EW / S) + 1, h = Math.ceil(EH / S) + 1
  const a = new Float32Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) a[j * w + i] = alpha(i * S, j * S)
  return { a, w, h, S, at: fadeAt({ a, w, h, S }) }
}

// Backing pixels per map unit: what the screen actually shows, but never more than
// `budget` pixels in all. A canvas larger than it is displayed is scaled down by the
// compositor on every frame, and the bled cover on a high-density screen would
// otherwise ask for ten million pixels.
function pixelsPerUnit(canvas, W, H, budget) {
  const css = canvas.getBoundingClientRect?.().width || W
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
  return Math.max(0.5, Math.min((css / W) * dpr, Math.sqrt(budget / (W * H))))
}

// The grid drawn over a painted layer, keeping only what it lets through.
function applyFade(ctx, fade) {
  const m = document.createElement('canvas')
  const mc = m.getContext?.('2d')
  if (!mc) return
  m.width = fade.w; m.height = fade.h
  const img = mc.createImageData(fade.w, fade.h)
  for (let k = 0; k < fade.a.length; k++) img.data[k * 4 + 3] = Math.round(255 * fade.a[k])
  mc.putImageData(img, 0, 0)
  ctx.save()
  ctx.globalCompositeOperation = 'destination-in'
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(m, 0, 0, fade.w * fade.S, fade.h * fade.S)
  ctx.restore()
}

export function windFade(W, H, seed = 0) {
  return fadeGrid(W, H, 4, (x, y) => {
    const e = Math.hypot((x - W * 0.56) / (W * 0.62), (y - H * 0.5) / (H * 0.6))
    // Two scales of fraying: broad lobes that push the edge in and out, and fine
    // wisps on top of them, so the boundary has no single line to read as its outline.
    const fray = 0.5 * (fbm(x / 230 + seed, y / 230) - 0.48) + 0.16 * (fbm(x / 46 - seed, y / 46 + 3.1) - 0.48)
    const u = Math.max(0, Math.min(1, (1.24 - e - fray) / 0.8))
    // A long, thinning tail rather than an S-curve: the air keeps going a little way
    // after it stops being visible, instead of meeting a soft wall.
    const t = u ** 1.7
    // …and is gone before the canvas ends, so no side shows as a straight cut.
    const bx = Math.max(0, Math.min(1, Math.min(x, W - x) / (W * 0.22))), by = Math.max(0, Math.min(1, Math.min(y, H - y) / (H * 0.26)))
    const b = bx * by
    return t * b * b * (3 - 2 * b)
  })
}

export function bleedFade(EW, EH, B, W, H, seed = 0) {
  const cx = B.left + W * 0.56, cy = B.top + H * 0.5
  const rim = 160
  return fadeGrid(EW, EH, 6, (x, y) => {
    const e = Math.hypot((x - cx) / (W * 0.7), (y - cy) / (H * 0.72))
    const fray = 0.5 * (fbm(x / 260 + seed, y / 260) - 0.48)
    const u = Math.max(0, Math.min(1, (1.4 - e - fray) / 0.9))
    // Under the copy the floor drops further, gradually, over the width of the column.
    const under = Math.max(0, Math.min(1, (x - B.left * 0.35) / (B.left * 0.75)))
    const floor = 0.05 + 0.25 * under
    const a = floor + (1 - floor) * u ** 1.4
    const g = Math.max(0, Math.min(1, Math.min(x, EW - x, y, EH - y) / rim))
    return a * g * g * (3 - 2 * g)
  })
}

// A canvas can be handed to a worker once, so the worker lives as long as the canvas
// does; a cleanup immediately followed by a re-run (React's development double-mount)
// keeps it rather than orphaning a canvas that can no longer be drawn on here.
const flowWorkers = new WeakMap()
const handedOver = new WeakSet()
function flowWorker(canvas) {
  let w = flowWorkers.get(canvas)
  if (w) { clearTimeout(w.end); return w }
  if (typeof Worker !== 'function' || !canvas.transferControlToOffscreen) return null
  try {
    const worker = new Worker(new URL('./windFlow.worker.js', import.meta.url), { type: 'module' })
    const off = canvas.transferControlToOffscreen()
    handedOver.add(canvas)
    worker.postMessage({ type: 'canvas', canvas: off }, [off])
    w = { worker, end: 0 }
    flowWorkers.set(canvas, w)
    return w
  } catch {
    return null
  }
}

// The streamlines. Drawn in a worker where the browser allows it — their thirty steps a
// second were what made the page itself stutter — and inline otherwise.
function useStreamlines(ref, field, W, H, on, focus = null, fade = null, still = false) {
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !on || !field) return undefined
    const k = pixelsPerUnit(canvas, W, H, 2.4e6)
    const grid = { vx: field.vx, vy: field.vy, cols: field.cols, rows: field.rows, G: field.G }
    const shade = fade && { a: fade.a, w: fade.w, h: fade.h, S: fade.S }
    const opts = { field: grid, fade: shade, W, H, focus, k, still }
    const observe = onSeen => {
      if (typeof IntersectionObserver !== 'function') return null
      const io = new IntersectionObserver(([e]) => onSeen(e.isIntersecting))
      io.observe(canvas)
      return io
    }
    const w = flowWorker(canvas)
    if (w) {
      w.worker.postMessage({ type: 'draw', opts })
      // Scrolled out of sight, it stops altogether.
      const io = observe(seen => w.worker.postMessage({ type: 'seen', seen }))
      return () => {
        io?.disconnect()
        w.worker.postMessage({ type: 'stop' })
        w.end = setTimeout(() => { w.worker.terminate(); flowWorkers.delete(canvas) }, 0)
      }
    }
    // A canvas already given to a worker cannot be drawn on here any more.
    if (handedOver.has(canvas)) return undefined
    const ctx = canvas.getContext?.('2d')
    if (!ctx) return undefined
    const run = runFlow(canvas, ctx, opts, { next: f => requestAnimationFrame(f), cancel: h => cancelAnimationFrame(h) })
    const io = observe(seen => (seen ? run.resume() : run.pause()))
    return () => { run.stop(); io?.disconnect() }
  }, [ref, field, W, H, on, focus, fade, still])
}

// Roughly how wide a label runs at a given font size: a CJK character is about twice
// the advance of a Latin one, so a translated label still finds room beside its storm.
// Where each storm's label goes. Placed one at a time, labels land on each other and
// their leader lines cross; this is the usual point-feature labelling instead: every
// label gets a ring of candidate spots around its storm, a placement is scored as a
// whole (labels overlapping labels or another storm's eye, leaders crossing leaders or
// running through another label, anything outside the frame, and a little for every
// unit of leader), and each label in turn moves to its best spot given the others
// until none moves. A few storms is a few hundred scorings, done once per weather.
// A label is a small dark plate: two lines of type with room round them.
const LABEL_PAD_X = 8, LABEL_PAD_Y = 6, LABEL_H = 32 + LABEL_PAD_Y * 2
const COMPACT_H = 14
// A desktop label is the name alone: what the storm holds is drawn at its eye, and
// read in full on hover.
const NAME_H = 22
const c_name = ({ c }) => c.name.toUpperCase()
function segsCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}
function segHitsBox(a, b, x) {
  const corners = [[x.x, x.y], [x.x + x.w, x.y], [x.x + x.w, x.y + x.h], [x.x, x.y + x.h]]
  for (let k = 0; k < 4; k++) if (segsCross(a, b, corners[k], corners[(k + 1) % 4])) return true
  return false
}
function overlap(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}
export function placeLabels(cells, widths, W, H, pad = 6, { h: LH = LABEL_H, padX = LABEL_PAD_X, rings = null, eye = 8 } = {}) {
  const options = cells.map((c, i) => {
    const w = widths[i] + padX * 2, out = []
    for (const rr of rings || [c.sigma * 0.45 + 14, c.sigma * 0.85 + 16, c.sigma * 1.3 + 20]) {
      for (let k = 0; k < 8; k++) {
        const a = -Math.PI / 4 + (k * Math.PI) / 4
        const px = c.x + Math.cos(a) * rr, py = c.y + Math.sin(a) * rr
        const cx = Math.cos(a), cy = Math.sin(a)
        const x = cx > 0.3 ? px : cx < -0.3 ? px - w : px - w / 2
        const y = cy > 0.3 ? py : cy < -0.3 ? py - LH : py - LH / 2
        const box = { x, y, w, h: LH }
        // The leader runs to the nearest point of the box.
        const end = [Math.max(x, Math.min(x + w, c.x)), Math.max(y, Math.min(y + LH, c.y))]
        out.push({ box, end, len: Math.hypot(end[0] - c.x, end[1] - c.y), right: cx })
      }
    }
    return out
  })
  const cost = (i, o, pick) => {
    const c = cells[i], b = o.box
    let v = o.len * 0.05 - o.right * 2
    const outX = Math.max(0, pad - b.x) + Math.max(0, b.x + b.w - (W - pad))
    const outY = Math.max(0, pad - b.y) + Math.max(0, b.y + b.h - (H - pad))
    // Out of frame is clipped and unreadable, which is worse than any overlap: a
    // fixed charge larger than every overlap cost, so it is only ever a last resort.
    v += (outX + outY) * 200 + (outX + outY > 0 ? 1e6 : 0)
    for (let j = 0; j < cells.length; j++) {
      if (j === i) continue
      const d = cells[j]
      // Another storm's eye under the label, or the label's leader through it.
      if (overlap(b, { x: d.x - eye, y: d.y - eye, w: eye * 2, h: eye * 2 })) v += 3000
      // …and, more mildly, over the heart of another storm, which it would hide.
      v += overlap(b, { x: d.x - d.sigma * 0.5, y: d.y - d.sigma * 0.5, w: d.sigma, h: d.sigma }) * 0.15
      const q = pick[j]
      if (!q) continue
      v += overlap(b, q.box) * 20
      if (segsCross([c.x, c.y], o.end, [d.x, d.y], q.end)) v += 2000
      if (segHitsBox([c.x, c.y], o.end, q.box)) v += 1200
      if (segHitsBox([d.x, d.y], q.end, b)) v += 1200
    }
    return v
  }
  // Largest storms first: they have the least room to move.
  const order = cells.map((_, i) => i).sort((a, b) => cells[b].sigma - cells[a].sigma)
  const pick = new Array(cells.length).fill(null)
  const best = i => {
    let top = null, tv = Infinity
    for (const o of options[i]) { const v = cost(i, o, pick); if (v < tv) { tv = v; top = o } }
    return top
  }
  for (const i of order) pick[i] = best(i)
  for (let pass = 0; pass < 8; pass++) {
    let moved = false
    for (const i of order) {
      const o = best(i)
      if (o !== pick[i]) { pick[i] = o; moved = true }
    }
    if (!moved) break
  }
  return pick
}

// The same value for as long as `key` is unchanged. The share page re-renders every
// minute for its clock and refetches every thirty seconds, handing over a new projects
// array each time; recomputing the weather from identical storms stalled the page for
// a second each time, and restarted a surface still being painted.
function useStableBy(value, key) {
  const [held, setHeld] = useState({ key, value })
  if (held.key !== key) {
    setHeld({ key, value })
    return value
  }
  return held.value
}

function textRoom(str, perChar) {
  let n = 0
  for (const ch of str) n += ch.codePointAt(0) > 0x2e80 ? 1.7 : 1
  return n * perChar
}

export default function WindMap({ projects, width = 960, height = 560, onOpen, actions = null, caption = null, extraViews = [], emptyLabel = null, bleed = null, scale = null, compact = false }) {
  const { t } = useShareT()
  const W = width, H = height
  const ref = useRef(null)
  const flowRef = useRef(null)
  const [view, setView] = useState('wind')
  const [keyOpen, setKeyOpen] = useState(false)
  const [hot, setHot] = useState(null)
  const bTop = bleed?.top ?? 0, bRight = bleed?.right ?? 0, bBottom = bleed?.bottom ?? 0, bLeft = bleed?.left ?? 0
  // The drawn area: the frame plus whatever bleeds past it. Labels stay in frame units.
  const EW = W + bLeft + bRight, EH = H + bTop + bBottom
  const fresh = useMemo(() => cellsOf(projects, W, H, scale || undefined), [projects, W, H, scale])
  const cells = useStableBy(fresh, JSON.stringify(fresh.map(c => [c.id, c.name, c.x, c.y, c.sigma, c.peak, c.late, c.failed, c.open, c.progress, c.warmth, c.tasks.length])))
  const unmapped = projects.filter(p => p.tasks.length === 0).length
  const drawn = useMemo(() => cells.map(c => ({ ...c, x: c.x + bLeft, y: c.y + bTop })), [cells, bLeft, bTop])
  const field = useMemo(() => (cells.length ? windField(cells, EW, EH, bleed ? 4 : 3, H, -bLeft, -bTop, scale?.eddy ?? 1) : null), [cells, EW, EH, H, bleed, bLeft, bTop, scale])
  const fade = useMemo(() => (bleed
    ? bleedFade(EW, EH, { top: bTop, left: bLeft }, W, H, seedOf(cells) % 97)
    : windFade(W, H, seedOf(cells) % 97)), [bleed, cells, EW, EH, bTop, bLeft, W, H])
  const layer = {
    position: 'absolute', left: `${(-bLeft / W) * 100}%`, top: `${(-bTop / H) * 100}%`,
    width: `${(EW / W) * 100}%`, height: `${(EH / H) * 100}%`, pointerEvents: 'none',
  }
  const labels = useMemo(() => {
    const texts = cells.map(c => {
      const name = (c.name.length > 24 ? `${c.name.slice(0, 23)}…` : c.name).toUpperCase()
      const counts = { open: String(c.open).padStart(2, '0'), total: String(c.tasks.length).padStart(2, '0'), pct: Math.round(c.progress * 100), late: c.late, failed: c.failed }
      const data = [
        t('share.wind.stormData', counts),
        ...(c.late ? [t('share.wind.stormLate', counts)] : []),
        ...(c.failed ? [t('share.wind.stormFailed', counts)] : []),
      ].join(' · ')
      return { c, name, data }
    })
    // A phone's labels are the name alone, in a line of small type with no plate: the
    // counts go to the list under the map, where they have room. Short leaders, and a
    // wide berth round every other eye, so a name is never read as its neighbour's.
    const spots = compact
      ? placeLabels(cells, texts.map(x => textRoom(c_name(x), 6.2)), W, H, 4, { h: COMPACT_H, padX: 2, rings: [8, 18, 32, 50], eye: 26 })
      : placeLabels(cells, texts.map(x => textRoom(x.name, 7.6)), W, H, 6, { h: NAME_H, padX: 6 })
    return texts.map((x, i) => ({ ...x, spot: spots[i] }))
  }, [cells, t, W, H, compact])
  // Listed top to bottom, then left to right, so the list reads in the map's order.
  const keyed = useMemo(() => [...labels].sort((a, b) => a.c.y - b.c.y || a.c.x - b.c.x), [labels])
  const extra = extraViews.find(v => v.key === view)
  const focus = useMemo(() => (bleed ? { x: bLeft - 120, y: bTop - 80, w: W + 240, h: H + 160 } : null), [bleed, bLeft, bTop, W, H])
  const still = useStillMotion()
  useStreamlines(flowRef, field, EW, EH, !extra && cells.length > 0, focus, fade, still)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!ctx || !field) return
    const scale = pixelsPerUnit(canvas, EW, EH, 4.5e6)
    const pw = Math.round(EW * scale), ph = Math.round(EH * scale)
    canvas.width = pw; canvas.height = ph
    const over = document.createElement('canvas')
    const octx = over.getContext('2d')
    over.width = pw; over.height = ph
    octx.setTransform(scale, 0, 0, scale, 0, 0)
    paintOverlay(octx, drawn, EW, EH)
    const compose = painter => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, pw, ph)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      painter.draw(ctx)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(over, 0, 0)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      applyFade(ctx, fade)
    }
    // A coarse surface at once, then the full one, painted a slice at a time between
    // frames so the streamlines keep moving, and swapped in when it is whole.
    const quick = windPainter(drawn, field, EW, EH, 2)
    quick.run(Infinity)
    compose(quick)
    const fine = windPainter(drawn, field, EW, EH, 1)
    let timer = 0
    const tick = () => {
      fine.run(30)
      if (fine.done()) compose(fine)
      else timer = setTimeout(tick, 0)
    }
    timer = setTimeout(tick, 0)
    return () => clearTimeout(timer)
  }, [drawn, field, EW, EH, view, bleed, fade])

  return (
    <div style={{ position: 'relative' }}>
      <div className="kt-wind-views">
        {actions && <div className="kt-wind-action">{actions}</div>}
        {extraViews.length > 0 && [['wind', t('share.wind.view')], ...extraViews.map(v => [v.key, v.label])].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            aria-pressed={view === key}
          >
            {label}
          </button>
        ))}
      </div>

      {extra ? extra.render() : cells.length === 0 ? (
        <div style={{ padding: '80px 0', color: 'var(--kt-muted)', textAlign: 'center' }}>{emptyLabel ?? t('share.wind.empty')}</div>
      ) : (
        <>
        <div style={{ position: 'relative', aspectRatio: `${W} / ${H}` }}>
          <canvas ref={ref} style={layer} aria-hidden="true" />
          <canvas ref={flowRef} style={layer} aria-hidden="true" />
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            // A picture when there is nothing to do with it; a group of buttons when each
            // storm opens its project, since inside an image they would be unreachable.
            role={onOpen ? 'group' : 'img'}
            aria-label={cells.map(c => [
              t('share.wind.stormLabel', { name: c.name, open: c.open, total: c.tasks.length }),
              ...(c.late ? [t('share.wind.stormLate', { late: c.late })] : []),
              ...(c.failed ? [t('share.wind.stormFailed', { failed: c.failed })] : []),
            ].join(', ')).join('; ')}
            style={{ position: 'absolute', inset: 0, display: 'block', overflow: 'visible' }}
          >
            {compact ? keyed.map(({ c, data, spot }) => (
              // On a phone six plates hide the weather they name: a numbered mark at each
              // eye, and the names in a list under the map.
              <g
                key={c.id}
                className="kt-wind-storm"
                fontFamily={MONO}
                style={{ cursor: onOpen ? 'pointer' : 'default' }}
                onClick={() => onOpen?.(c.id)}
                {...(onOpen && { role: 'button', tabIndex: 0, 'aria-label': `${c.name}: ${data}`, onKeyDown: e => {
                  if (e.key !== 'Enter' && e.key !== ' ') return
                  e.preventDefault()
                  onOpen(c.id)
                } })}
              >
                <circle cx={c.x} cy={c.y} r={c.sigma * 1.1} fill="transparent" />
                <line x1={c.x} y1={c.y} x2={spot.end[0]} y2={spot.end[1]} stroke="var(--kt-ink)" strokeOpacity="0.45" strokeWidth="1" />
                <circle cx={c.x} cy={c.y} r="3" fill="none" stroke="var(--kt-ink)" strokeWidth="1.2" />
                {/* A thin wash under the type, not a plate: over a white core bare type is lost. */}
                <rect x={spot.box.x} y={spot.box.y} width={spot.box.w} height={spot.box.h} fill="var(--kt-bg, #070b10)" fillOpacity="0.62" />
                <text x={spot.box.x + 2} y={spot.box.y + COMPACT_H - 4} fontSize={10} letterSpacing={0.6} fill="var(--kt-ink)">{c_name({ c })}</text>
              </g>
            )) : [...labels].sort((a, b) => (a.c.id === hot) - (b.c.id === hot)).map(({ c, name, data, spot }) => {
              const { box, end } = spot
              const lit = hot === c.id
              const trouble = c.late + c.failed > 0
              // The frame round the storm's reach, in corners only, drawn while it is pointed at.
              const r = c.sigma * 0.95, k = Math.min(14, r * 0.3)
              const fx = c.x - r, fy = c.y - r, fw = r * 2
              const corners = [[fx, fy, 1, 1], [fx + fw, fy, -1, 1], [fx, fy + fw, 1, -1], [fx + fw, fy + fw, -1, -1]]
                .map(([x, y, sx, sy]) => `M${x},${y + sy * k}V${y}H${x + sx * k}`).join('')
              // The card opens beside the frame, on whichever side has room.
              const lines = [
                t('share.wind.stormData', { open: String(c.open).padStart(2, '0'), total: String(c.tasks.length).padStart(2, '0'), pct: Math.round(c.progress * 100) }),
                ...(c.late ? [t('share.wind.stormLate', { late: c.late })] : []),
                ...(c.failed ? [t('share.wind.stormFailed', { failed: c.failed })] : []),
              ]
              const cw = Math.max(textRoom(name, 7.6), ...lines.map(l => textRoom(l, 6.6))) + 20
              const ch = 30 + lines.length * 15
              const right = fx + fw + 10 + cw <= W
              const cx0 = right ? fx + fw + 10 : fx - 10 - cw
              const cy0 = Math.max(4, Math.min(H - ch - 4, fy))
              const arc = Math.max(0, Math.min(1, c.progress))
              const RR = 6
              const a1 = -Math.PI / 2 + arc * Math.PI * 2
              const arcPath = arc >= 0.999
                ? `M${c.x},${c.y - RR}a${RR},${RR} 0 1 1 0,${RR * 2}a${RR},${RR} 0 1 1 0,${-RR * 2}`
                : `M${c.x},${c.y - RR}A${RR},${RR} 0 ${arc > 0.5 ? 1 : 0} 1 ${c.x + RR * Math.cos(a1)},${c.y + RR * Math.sin(a1)}`
              return (
                <g
                  key={c.id}
                  className="kt-wind-storm"
                  fontFamily={MONO}
                  data-ask={`project:${c.name}`}
                  style={{ cursor: onOpen ? 'pointer' : 'default' }}
                  onClick={() => onOpen?.(c.id)}
                  onMouseEnter={() => setHot(c.id)}
                  onMouseLeave={() => setHot(h => (h === c.id ? null : h))}
                  onFocus={() => setHot(c.id)}
                  onBlur={() => setHot(h => (h === c.id ? null : h))}
                  {...(onOpen && {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `${c.name}: ${data}`,
                    onKeyDown: e => {
                      if (e.key !== 'Enter' && e.key !== ' ') return
                      e.preventDefault()
                      onOpen(c.id)
                    },
                  })}
                >
                  <circle cx={c.x} cy={c.y} r={c.sigma * 0.95} fill="transparent" />
                  <line x1={c.x} y1={c.y} x2={end[0]} y2={end[1]} stroke="var(--kt-ink)" strokeOpacity={lit ? 0.9 : 0.45} strokeWidth="1" />
                  {/* At the eye, how much is done: a ring that closes as the work does. */}
                  <circle cx={c.x} cy={c.y} r={RR + 3} fill="var(--kt-bg, #070b10)" fillOpacity="0.7" />
                  <circle cx={c.x} cy={c.y} r={RR} fill="none" stroke="var(--kt-ink)" strokeOpacity="0.3" strokeWidth="1.6" />
                  {arc > 0 && <path d={arcPath} fill="none" stroke="var(--kt-ink)" strokeWidth="1.6" />}
                  {/* Work that failed or ran late: one red mark, the state machine's own colour. */}
                  {trouble && <rect x={c.x + RR + 4} y={c.y - RR - 6} width="5" height="5" fill="var(--kt-status-failed, #fb7185)" />}
                  <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="var(--kt-bg, #070b10)" fillOpacity={lit ? 0.85 : 0.55} />
                  <text x={box.x + 6} y={box.y + 15} fontSize={12} fontWeight={600} letterSpacing={0.6} fill="var(--kt-ink)">{name}</text>
                  {lit && (
                    <g pointerEvents="none">
                      <path d={corners} fill="none" stroke="var(--kt-ink)" strokeWidth="1" />
                      <rect x={cx0} y={cy0} width={cw} height={ch} fill="var(--kt-bg, #070b10)" fillOpacity="0.92" stroke="var(--kt-ink)" strokeOpacity="0.35" strokeWidth="1" />
                      <text x={cx0 + 10} y={cy0 + 18} fontSize={12} fontWeight={700} letterSpacing={0.6} fill="var(--kt-ink)">{name}</text>
                      {lines.map((l, i) => (
                        <text key={l} x={cx0 + 10} y={cy0 + 36 + i * 15} fontSize={10.5} letterSpacing={0.4} fill={i > 0 ? 'var(--kt-status-failed, #fb7185)' : 'var(--kt-ink)'} fillOpacity={i > 0 ? 1 : 0.8}>{l}</text>
                      ))}
                    </g>
                  )}
                </g>
              )
            })}
          </svg>
          {/* A project with no tasks raises no storm; saying so keeps the map's count
              the same as the page's. */}
          {unmapped > 0 && <span className="kt-wind-unmapped">{t('share.wind.unmapped', { count: unmapped })}</span>}
        </div>
        {compact && (
          <ol className="kt-wind-list">
            {keyed.map(({ c, data }) => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen?.(c.id)} disabled={!onOpen}>
                  <span>{c.name}</span>
                  <small>{data}</small>
                </button>
              </li>
            ))}
          </ol>
        )}
        </>
      )}

      <div className={`kt-terrain-key${keyOpen ? ' is-open' : ''}`}>
        <button type="button" className="kt-terrain-key-toggle" aria-expanded={keyOpen} aria-label={t('share.wind.keyLabel')} onClick={() => setKeyOpen(o => !o)}>?</button>
        <div className="kt-terrain-key-pop">
          {caption && <span>{caption}</span>}
          <span style={{ display: 'grid', gap: 6 }}>
            <i style={{ display: 'block', height: 8, background: WIND_LEGEND }} />
            <span style={{ display: 'flex', justifyContent: 'space-between' }}><span>{t('share.wind.keyCalm')}</span><span>{t('share.wind.keyOpen')}</span></span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><i style={{ width: 10, height: 10, background: '#f0465a', display: 'inline-block' }} />{t('share.wind.keyOverdue')}</span>
            <span>{t('share.wind.keyRecency')}</span>
          </span>
          {onOpen && <span>{t('share.wind.keyClick')}</span>}
        </div>
      </div>
    </div>
  )
}
