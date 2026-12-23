import { AXIS } from './terrain'

const sub = (a, b) => a.map((v, i) => v - b[i])
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = a => { const l = Math.hypot(...a); return a.map(v => v / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const mix = (a, b, t) => a + (b - a) * t

const DIST = 33
const TILT = 0.236
/** Depth of the time axis: just in front of the nearest mountain. */
export const AXIS_Z = 7.5
const HOME_X = 6.15

/**
 * A long lens from far away: near and far mountains keep comparable sizes, and the
 * date axis stays straight enough to read against.
 *
 * @param view {x, az, k} what to look at, from which side, how close
 * @param box  {w, h, foot, inset, small, project, fold, hero} the space it has to fill
 */
export function camera(view, box) {
  const { w, foot, inset, small, project, look, fold = 0, hero } = box
  const at = [view.x, 0.55, 4]
  const pos = [
    at[0] + DIST * Math.cos(TILT) * Math.sin(view.az),
    at[1] + DIST * Math.sin(TILT),
    at[2] + DIST * Math.cos(TILT) * Math.cos(view.az),
  ]
  const f = unit(sub(at, pos)), r = unit(cross(f, [0, 1, 0])), up = cross(r, f)
  const left = small ? 20 : inset + 5, avail = w - left - (small ? 20 : 48)
  // A project's header is short on purpose; its mountain is sized by the width alone.
  const wide = small ? avail / 6.6 : avail / 13.75
  let F = (project ? wide : Math.min(wide, (foot - 90) / (small ? 4.2 : 5.1))) * DIST * view.k
  let cx = small ? w / 2 : left + avail * 0.51
  let cy = foot - (small ? 34 : 78)
  if (look) {
    // The view follows the lit mountain, so `at` is where that mountain stands.
    F *= look.zoom
    if (!look.wide) cx = w * look.at
  }
  if (project) {
    F *= mix(1, small ? 0.42 : 0.21, fold)
    cx = mix(w * (small ? 0.66 : 0.735), w - (small ? 70 : 430), fold)
    cy = mix(hero - (small ? 40 : 62), small ? 66 : 76, fold)
  }
  const a = sub([view.x, 0, AXIS_Z], pos)
  return { pos, f, r, up, F, cx, cy: cy + dot(a, up) / dot(a, f) * F, w, h: box.h }
}

export function project(c, x, y, z) {
  const d = sub([x, y, z], c.pos), k = dot(d, c.f)
  return [c.cx + dot(d, c.r) / k * c.F, c.cy - dot(d, c.up) / k * c.F]
}

export function matrix(c) {
  const n = 8, f = 130, X = 2 * c.F / c.w, Y = 2 * c.F / c.h, ox = 2 * c.cx / c.w - 1, oy = 1 - 2 * c.cy / c.h
  const zz = (f + n) / (f - n), zw = -2 * f * n / (f - n)
  const R = [[...c.r, -dot(c.r, c.pos)], [...c.up, -dot(c.up, c.pos)], [...c.f, -dot(c.f, c.pos)]]
  const m = []
  for (let i = 0; i < 4; i++) m.push(X * R[0][i] + ox * R[2][i], Y * R[1][i] + oy * R[2][i], zz * R[2][i] + (i === 3 ? zw : 0), R[2][i])
  return m
}

/** Where to stand for a given mountain. `wide` frames the whole range. */
export function stand(peak, { small, project, look, wide }) {
  if (look && !look.wide && !small) return { x: peak[0], az: 0, k: 1 }
  if (project) return { x: peak[0], az: 0.1, k: small ? 1.05 : 1.27 }
  if (small) return { x: peak[0], az: 0, k: 1 }
  if (wide) return { x: HOME_X, az: 0, k: 1 }
  return { x: HOME_X + (peak[0] - HOME_X) * 0.16, az: (HOME_X - peak[0]) * 0.034 + (peak[2] < 3 ? 0.03 : -0.02), k: 1.1 }
}

export { AXIS, DIST }
