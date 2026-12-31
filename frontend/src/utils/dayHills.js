// How often a project was updated, as hills: the pure half of a row of "Updates by project"
// (ADR-0197). Counts a day in, heights in pixels out.

/** Lines a row is built of, one a weekday. */
export const DAYS = 7

/** How high an update a week stands, while the busiest week of all is between `LOW` and `MOST`. */
const EACH = 2
const LOW = 30, MOST = 60
/** What the first update adds to that, so a quiet project is no flat line beside a busy one. */
const LIFT = 1.5
/** The least room a row has. */
const ROOM = 20
/** How far an update reaches, in days. */
const REACH = 12
/** Days until its hill starts to fall in a straight run, and how fast it falls from there. */
const TIP = 1, SIDE = 1.4

/** Two lines nearer than the first are one, and further apart than the second are two. */
const NEAR = 0.9, APART = 2.6

/** 0 up to `from`, 1 past `to`, and a soft step between. */
export const step = (from, to, v) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** How steeply `line` climbs at `x`. */
export const climb = (line, x) => (line[Math.min(line.length - 1, x + 2)] - line[Math.max(0, x - 2)]) / 4

/** How much of an update is seen `days` away from it: a narrow top and long sides, as a mountain has. */
const hill = days => Math.exp(-(Math.sqrt(1 + (days / TIP) ** 2) - 1) * TIP / SIDE)

/**
 * `daily` (the counts of whole weeks, oldest first) over `width` pixels, on the scale where the
 * busiest week of any project is `most`: `lines`, each a height at every pixel from 0 to
 * `width`, the lowest first. The last is how often it was updated around that day, in updates a
 * week; the one before leaves out one weekday, and so on down. Also the `height` they need.
 */
export function dayHills(daily, most, width) {
  const scale = Math.min(MOST, Math.max(LOW, most * EACH)) / most
  const lines = Array.from({ length: DAYS }, () => new Float32Array(width + 1))
  for (let x = 0; x <= width; x++) {
    const day = x / width * daily.length - 0.5, brought = new Array(DAYS).fill(0)
    // Near either end part of the hill is off the picture, so it is weighed by what is on it.
    let seen = 0
    for (let d = Math.max(0, Math.ceil(day - REACH)); d <= Math.min(daily.length - 1, day + REACH); d++) {
      const share = hill(d - day)
      seen += share
      brought[d % DAYS] += share * daily[d]
    }
    const often = brought.reduce((a, b) => a + b, 0) * 7 / seen
    if (!often) continue
    const tall = often * scale + LIFT * (1 - Math.exp(-often))
    let sum = 0
    brought.forEach((n, i) => { sum += n * 7 / seen; lines[i][x] = sum / often * tall })
  }
  return { lines, height: Math.ceil(Math.max(ROOM, ...lines[DAYS - 1])) }
}

/**
 * How much of each of `lines` there is room for at every pixel, 0 to 1. The highest is always
 * there; one below it gives way where a line that is drawn runs too near over it, or the ground
 * under it, measured across the slope: on a steep side lines are nearer than they are high apart.
 */
export function presence(lines) {
  const there = lines.map(line => new Float32Array(line.length))
  for (let x = 0; x < lines[0].length; x++) {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (i === lines.length - 1) { there[i][x] = 1; continue }
      const tall = lines[i][x], lean = Math.hypot(1, climb(lines[i], x))
      let left = step(0.6, 2.4, tall)
      for (let k = i + 1; k < lines.length && left; k++) left *= 1 - there[k][x] * (1 - step(NEAR, APART, (lines[k][x] - tall) / lean))
      there[i][x] = left
    }
  }
  return there
}

/**
 * Where to mark week `at` on `line`, the highest of `daily`'s lines: on the highest top inside
 * it, or on its busiest day where it has none (the higher of two alike). Its highest point may be the side of a hill that
 * belongs to the week beside it. Null in a week without an update.
 */
export function markOf(line, daily, at) {
  const width = line.length - 1, days = daily.slice(at * 7, at * 7 + 7), most = Math.max(...days)
  if (!most) return null
  const px = width / daily.length
  let best = null
  for (let x = Math.max(1, Math.ceil(at * 7 * px)); x <= Math.min(width - 1, (at * 7 + 7) * px); x++) {
    if (line[x] > line[x - 1] && line[x] >= line[x + 1] && !(best !== null && line[best] >= line[x])) best = x
  }
  if (best !== null) return best
  const busiest = days.flatMap((n, d) => (n === most ? Math.round((at * 7 + d + 0.5) * px) : []))
  return busiest.reduce((a, b) => (line[b] > line[a] ? b : a))
}
