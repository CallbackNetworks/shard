/**
 * The land under the Overview and a project (ADR-0176).
 *
 * Every task that is being waited on pushes the ground up a little at the day it
 * was due, so a mountain is a pile-up and its height is how many. The shape is a
 * pure function of the tasks: the same work always draws the same mountain, which
 * is what makes it recognisable from one visit to the next.
 *
 * `planLand` decides where things stand and is cheap. `raise` and `light` are the
 * expensive half and run in a worker. Nothing here touches the DOM.
 */

export const GRID = { W: 1200, H: 720, X0: -1.5, Z0: -1.5, C: 0.0125 }
export const AXIS = 12 // length of the time axis in world units; "today" sits at the end
export const SUN = (() => {
  const v = [-0.86, 0.4, 0.1]
  const l = Math.hypot(...v)
  return v.map(a => a / l)
})()

const DAY = 864e5
export const SX = 0.36
const SZ = 0.4
// Below this many dated tasks the due dates describe nothing, so the land falls
// back to when each open task was written down.
const ENOUGH_DATED = 6
const MAX_MONTHS = 18

const time = value => {
  const n = value ? Date.parse(value) : NaN
  return Number.isFinite(n) ? n : null
}
const isOpen = task => task.status !== 'done' && task.status !== 'failed'
const startOfDay = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) }

/**
 * @returns {{basis:'due'|'added', start:number, end:number, x:(t:number)=>number,
 *            months:{t:number,x:number}[], rows:{id:string,name:string,z:number,xs:number[],mid:number}[]}}
 */
export function planLand(projects, now = new Date()) {
  const today = startOfDay(now)
  const pick = (project, anchor) => [...(project.tasks || []), ...(project.nested_tasks || [])]
    .filter(isOpen)
    .map(anchor)
    .filter(t => t != null && t <= today)

  const byDue = projects.map(p => pick(p, t => time(t.due_date)))
  const basis = byDue.reduce((n, a) => n + a.length, 0) >= ENOUGH_DATED ? 'due' : 'added'
  const anchors = basis === 'due' ? byDue : projects.map(p => pick(p, t => time(t.created_at)))

  const flat = anchors.flat()
  const floor = new Date(today)
  floor.setUTCMonth(floor.getUTCMonth() - MAX_MONTHS)
  const oldest = flat.length ? Math.max(Math.min(...flat), floor.getTime()) : today - 90 * DAY
  const first = new Date(Math.min(oldest, today - 28 * DAY))
  const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1)
  const x = axis(start, today)

  const rows = projects
    .map((p, i) => {
      const xs = anchors[i].map(x).sort((a, b) => a - b)
      return { id: p.id, name: p.name, xs, mid: xs[xs.length >> 1] }
    })
    .filter(r => r.xs.length)
    .sort((a, b) => a.mid - b.mid)
  // Older pile-ups stand further back, so the recent ones are never hidden.
  rows.forEach((r, i) => { r.z = rows.length > 1 ? 0.2 + i * 5.6 / (rows.length - 1) : 3 })

  return { basis, start, end: today, x, months: monthsOf(start, today, x), rows }
}

const axis = (start, today) => t => Math.max(0, Math.min(AXIS, (t - start) / (today - start) * AXIS))

function monthsOf(start, today, x) {
  const months = []
  for (let d = new Date(start); d.getTime() < today; d.setUTCMonth(d.getUTCMonth() + 1)) {
    months.push({ t: d.getTime(), x: x(d.getTime()) })
  }
  return months
}

/**
 * The same land from places worked out elsewhere (ADR-0195). A share page holds one
 * project, or one person's, and where a mountain stands depends on all of the owner's;
 * so the server, which has them all (`services/land.py`, this file's twin), says where
 * the axis starts and which row each project is given, and today is the reader's own.
 *
 * @param {{basis:'due'|'added', start:number}} range
 * @param {{id:string, name:string, z:number|null, anchors:number[]}[]} placed
 */
export function landFrom(range, placed, now = new Date()) {
  const today = startOfDay(now), start = Math.min(range?.start ?? today - 90 * DAY, today - DAY)
  const x = axis(start, today)
  const rows = (placed || [])
    .map(p => {
      const xs = (p.anchors || []).filter(t => t <= today).map(x).sort((a, b) => a - b)
      return { id: p.id, name: p.name, xs, mid: xs[xs.length >> 1], z: p.z }
    })
    .filter(r => r.xs.length && r.z != null)
    .sort((a, b) => a.z - b.z)
  return { basis: range?.basis || 'added', start, end: today, x, months: monthsOf(start, today, x), rows }
}

/** Where a row is highest, found on the finished ground rather than guessed. */
export function findPeak(row, heightAt) {
  let px = row.mid
  let best = -1
  for (let x = row.xs[0] - 0.3; x <= row.xs[row.xs.length - 1] + 0.3; x += 0.03) {
    let sum = 0
    for (const q of row.xs) sum += Math.exp(-((x - q) ** 2) / (2 * SX * SX))
    if (sum > best) { best = sum; px = x }
  }
  let peak = [px, -1, row.z]
  for (let x = px - 0.22; x <= px + 0.22; x += GRID.C) {
    for (let z = row.z - 0.16; z <= row.z + 0.16; z += GRID.C) {
      const h = heightAt(x, z)
      if (h > peak[1]) peak = [x, h, z]
    }
  }
  return peak
}

/** Raise the ground: pile up, roughen, then let water run down it. */
export function raise(rows) {
  const { W, H, X0, Z0, C } = GRID
  const h = new Float32Array(W * H)
  for (const r of rows) for (const x of r.xs) {
    const i0 = Math.max(0, Math.floor((x - SX * 3.5 - X0) / C))
    const i1 = Math.min(W - 1, Math.ceil((x + SX * 3.5 - X0) / C))
    const j0 = Math.max(0, Math.floor((r.z - SZ * 3.5 - Z0) / C))
    const j1 = Math.min(H - 1, Math.ceil((r.z + SZ * 3.5 - Z0) / C))
    for (let j = j0; j <= j1; j++) {
      const dz = (Z0 + j * C - r.z) / SZ
      for (let i = i0; i <= i1; i++) {
        const dx = (X0 + i * C - x) / SX
        const q = dx * dx + dz * dz
        if (q <= 12) h[j * W + i] += 0.17 * Math.exp(-q / 2)
      }
    }
  }
  for (let k = 0; k < W * H; k++) h[k] = 2 * (1 - Math.exp(-h[k] / 1.15))

  // Seeded, never Math.random: the same work has to draw the same mountain.
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const P = new Uint8Array(512)
  for (let i = 0; i < 256; i++) P[i] = P[i + 256] = rnd() * 256
  const grad = (k, x, y) => { const a = k / 256 * 6.2832; return Math.cos(a) * x + Math.sin(a) * y }
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10)
  const noise = (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y
    const a = P[(X & 255) + P[Y & 255]], b = P[((X + 1) & 255) + P[Y & 255]]
    const d = P[(X & 255) + P[(Y + 1) & 255]], e = P[((X + 1) & 255) + P[(Y + 1) & 255]]
    const p = fade(u), q = fade(v)
    return (grad(a, u, v) * (1 - p) + grad(b, u - 1, v) * p) * (1 - q) + (grad(d, u, v - 1) * (1 - p) + grad(e, u - 1, v - 1) * p) * q
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = i * C, z = j * C, k = j * W + i
    const wx = x + 0.35 * noise(x * 1.1, z * 1.1 + 9), wz = z + 0.35 * noise(x * 1.1 + 5, z * 1.1)
    let a = 1, f = 1.3, r = 0
    for (let o = 0; o < 6; o++) { r += a * (1 - Math.abs(noise(wx * f, wz * f)) * 2.2 - 0.45); a *= 0.48; f *= 2.07 }
    h[k] += r * (0.3 * Math.pow(h[k], 0.8) + 0.012)
  }

  const er = 3
  const brush = []
  let bw = 0
  for (let y = -er; y <= er; y++) for (let x = -er; x <= er; x++) {
    const w = er - Math.hypot(x, y)
    if (w > 0) { brush.push([x, y, w]); bw += w }
  }
  for (let d = 0; d < 300000; d++) {
    let x = er + 1 + rnd() * (W - 2 * er - 3), y = er + 1 + rnd() * (H - 2 * er - 3)
    let dx = 0, dy = 0, v = 1, w = 1, sd = 0
    for (let l = 0; l < 42; l++) {
      const X = x | 0, Y = y | 0, u = x - X, q = y - Y, k = Y * W + X
      const a = h[k], b = h[k + 1], c = h[k + W], e = h[k + W + 1]
      const gx = (b - a) * (1 - q) + (e - c) * q, gy = (c - a) * (1 - u) + (e - b) * u
      const hh = a * (1 - u) * (1 - q) + b * u * (1 - q) + c * (1 - u) * q + e * u * q
      dx = dx * 0.08 - gx * 0.92; dy = dy * 0.08 - gy * 0.92
      const L = Math.hypot(dx, dy)
      if (L < 1e-7) break
      dx /= L; dy /= L; x += dx; y += dy
      if (x < er + 1 || y < er + 1 || x > W - er - 2 || y > H - er - 2) break
      const X2 = x | 0, Y2 = y | 0, u2 = x - X2, q2 = y - Y2, k2 = Y2 * W + X2
      const dh = h[k2] * (1 - u2) * (1 - q2) + h[k2 + 1] * u2 * (1 - q2) + h[k2 + W] * (1 - u2) * q2 + h[k2 + W + 1] * u2 * q2 - hh
      const cap = Math.max(-dh, 0.0002) * v * w * 5
      if (sd > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sd) : (sd - cap) * 0.25
        sd -= dep
        h[k] += dep * (1 - u) * (1 - q); h[k + 1] += dep * u * (1 - q); h[k + W] += dep * (1 - u) * q; h[k + W + 1] += dep * u * q
      } else {
        const e2 = Math.min((cap - sd) * 0.28, -dh)
        for (const [bx, by, wt] of brush) h[(Y + by) * W + X + bx] -= e2 * wt / bw
        sd += e2
      }
      v = Math.sqrt(Math.max(0, v * v - dh * 30)); w *= 0.985
    }
  }
  const soft = blur(h, 1)
  for (let k = 0; k < W * H; k++) h[k] = h[k] * 0.45 + soft[k] * 0.55
  return h
}

function blur(src, r) {
  const { W, H } = GRID
  let a = src
  for (let p = 0; p < 2; p++) {
    const b = new Float32Array(W * H), c = new Float32Array(W * H)
    for (let j = 0; j < H; j++) {
      let t = 0
      for (let i = -r; i <= r; i++) t += a[j * W + Math.max(0, i)]
      for (let i = 0; i < W; i++) { b[j * W + i] = t / (2 * r + 1); t += a[j * W + Math.min(W - 1, i + r + 1)] - a[j * W + Math.max(0, i - r)] }
    }
    for (let i = 0; i < W; i++) {
      let t = 0
      for (let j = -r; j <= r; j++) t += b[Math.max(0, j) * W + i]
      for (let j = 0; j < H; j++) { c[j * W + i] = t / (2 * r + 1); t += b[Math.min(H - 1, j + r + 1) * W + i] - b[Math.max(0, j - r) * W + i] }
    }
    a = c
  }
  return a
}

/**
 * Bake what does not change with the camera: height, sun shadow, how enclosed each
 * point is, and the slope. The renderer then only has to look these up.
 */
export function light(h) {
  const { W, H, C } = GRID
  const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x) }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    h[j * W + i] *= ss(0, 0.08, Math.min(i / (W - 1), 1 - i / (W - 1), j / (H - 1), 1 - j / (H - 1)))
  }
  const b1 = blur(h, 5), b2 = blur(h, 24)
  const ground = new Float32Array(W * H * 4), slope = new Float32Array(W * H * 4)
  const at = (x, y) => { const X = x | 0, Y = y | 0, u = x - X, v = y - Y, k = Y * W + X; return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + W] * (1 - u) + h[k + W + 1] * u) * v }
  let top = 0
  for (const v of h) if (v > top) top = v
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i
    let sh = 1, t = 1.2
    for (let n = 0; n < 170; n++) {
      const x = i + SUN[0] * t, y = j + SUN[2] * t, Y = h[k] + 0.004 + SUN[1] * t * C
      if (Y > top || x < 0 || y < 0 || x > W - 2 || y > H - 2) break
      sh = Math.min(sh, 0.5 + (Y - at(x, y)) * 10 / (t * C))
      if (sh <= 0) { sh = 0; break }
      t += 1 + t * 0.02
    }
    ground[k * 4] = h[k]
    ground[k * 4 + 1] = h[k]
    ground[k * 4 + 2] = ss(0, 1, sh)
    ground[k * 4 + 3] = Math.max(0, Math.min(1, 0.62 + (h[k] - b1[k]) * 9 + (h[k] - b2[k]) * 1.5))
    slope[k * 4] = (h[j * W + Math.max(0, i - 1)] - h[j * W + Math.min(W - 1, i + 1)]) / (2 * C)
    slope[k * 4 + 1] = (h[Math.max(0, j - 1) * W + i] - h[Math.min(H - 1, j + 1) * W + i]) / (2 * C)
  }
  return [ground, slope]
}
