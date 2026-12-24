import { DAY, DAYS, gapsOf } from '../../utils/deliveryStanding'

// One place's line (ADR-0186). The curve is how much arrived, smoothed over an hour and a
// half: each day keeps a shape of its own, and where nothing was sent the line lies flat.
// It is drawn only while things arrive: from the first miss of a silence to the next
// arrival there is no line, and each message that did not arrive hangs under it as a mark.

const f1 = n => n.toFixed(1)
const path = pts => pts.map((p, i) => (i ? 'L' : 'M') + f1(p[0]) + ' ' + f1(p[1])).join('')

/** How far the smoothing reaches, in pixels. Never finer than the pen can draw. */
export const blur = day => Math.max(day * 0.06, 2.4)

export function density(p, X, sig) {
  const ok = p.sent.filter(x => x.state === 'ok').map(x => X(x.at))
  return x => {
    let sum = 0
    for (const o of ok) {
      const d = (x - o) / sig
      if (d > -5 && d < 5) sum += Math.exp(-d * d / 2)
    }
    return sum
  }
}

/** The tallest any line gets, so every place is drawn to one scale. */
export function peakOf(places, X, sig) {
  let peak = 0
  for (const p of places) {
    const d = density(p, X, sig)
    for (const x of p.sent) if (x.state === 'ok') peak = Math.max(peak, d(X(x.at)))
  }
  return peak || 1
}

/**
 * @param o X (time → x), x0/x1 (where the line may run), y (its foot), h (its height),
 *   peak, now, back, keep (least room between two marks), end (the stub towards the name)
 * @returns the pieces to draw, and `endY`: where the line meets the name
 */
export function strandOf(p, o) {
  const { X, x0, x1, y, h, peak, now } = o
  const sig = blur((x1 - X(now - DAYS * DAY)) / DAYS), d = density(p, X, sig), step = 0.75
  const gaps = gapsOf(p, now, { back: o.back }).map(([a, z]) => [X(a) - 3, Math.max(X(z) - 3, X(a) + 4)])
  const runs = []
  let at = x0
  for (const [a, z] of gaps) {
    if (a > at + 4) runs.push([at, a])
    at = Math.max(at, z)
  }
  if (at < x1 - 1) runs.push([at, x1])
  const out = { faces: [], lines: [], marks: [], end: null, endY: y - 7 }
  for (const [a, z] of runs) {
    const ease = Math.min(sig * 3, (z - a) / 2), pts = []
    for (let x = a; ; x = Math.min(z, x + step)) {
      const u = Math.max(0, Math.min(1, a <= x0 ? 1 : (x - a) / ease, z >= x1 - 1 ? 1 : (z - x) / ease)), soft = u * u * (3 - 2 * u)
      pts.push([x, y - h * (d(x) / peak) ** 0.6 * soft])
      if (x >= z) break
    }
    out.faces.push(`${path(pts)}L${f1(z)} ${y}L${f1(a)} ${y}Z`)
    out.lines.push({ d: path(pts), fade: a <= x0 })
    if (z >= x1 - 1) {
      out.endY = pts.at(-1)[1]
      if (o.end) out.end = `M${f1(x1)} ${f1(out.endY)}H${f1(x1 + 13)}`
    }
  }
  // One mark for each message, however close together they were sent.
  let run = []
  const flush = () => {
    if (!run.length) return
    const gap = gaps.find(([a, z]) => run[0].u >= a && run[0].u <= z) || [run[0].u, run.at(-1).u + o.keep * run.length]
    const to = Math.min(x1 - 1, gap[1]), room = Math.min(o.keep, (to - gap[0]) / run.length)
    let edge = -1e9
    run.forEach(m => { m.u = Math.max(m.u, edge + room); edge = m.u })
    edge = to + room
    ;[...run].reverse().forEach(m => { m.u = Math.min(m.u, edge - room); edge = m.u })
    run.forEach(m => { if (m.u > x0 + 2) out.marks.push({ x: +m.u.toFixed(2), dim: m.x.state === 'cut' }) })
    run = []
  }
  p.sent.forEach(x => { if (x.state === 'ok') flush(); else run.push({ x, u: X(x.at) }) })
  flush()
  return out
}

export { DAY, DAYS }
