// The one trend line of the app: thin and soft, with its real values on it.
//
// A cubic through every point that never rises above or dips below its neighbours
// (Fritsch-Carlson), so a stretch where nothing happened stays flat and the curve claims
// no more than was counted. Pure: points in, an SVG path out.

const f = n => n.toFixed(1)

/** How steeply the curve passes through each of `points`. */
function leansOf(points) {
  const n = points.length, slope = []
  for (let i = 0; i < n - 1; i++) slope.push((points[i + 1][1] - points[i][1]) / ((points[i + 1][0] - points[i][0]) || 1))
  const lean = [slope[0]]
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1], b = slope[i]
    // Flat wherever the direction changes, or the curve would overshoot the value there.
    lean.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b))
  }
  lean.push(slope[n - 2])
  return lean
}

/** The curve itself, lifted over each stretch between two points that are both `idle`. */
function draw(points, lean, idle = () => false) {
  let path = '', down = false
  for (let i = 0; i < points.length - 1; i++) {
    if (idle(i) && idle(i + 1)) { down = false; continue }
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], third = (x1 - x0) / 3
    if (!down) path += `M${f(x0)} ${f(y0)}`
    down = true
    path += `C${f(x0 + third)} ${f(y0 + lean[i] * third)} ${f(x1 - third)} ${f(y1 - lean[i + 1] * third)} ${f(x1)} ${f(y1)}`
  }
  return path
}

/** A path through `points` (`[x, y]`, left to right). */
export function softLine(points) {
  if (!points.length) return ''
  if (points.length < 3) return points.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('')
  return draw(points, leansOf(points))
}

/**
 * Paths for lines stacked on one another over `floor`, the top one first: the same soft
 * lines, except that none crosses the one above it on the way from one point to the next.
 * Nothing is drawn where the top one lies on the floor, nor where another lies on the one
 * above it. All of them have their points (three or more) at the same places across.
 */
export function softLayers(lines, floor) {
  let above = null
  return lines.map(points => {
    const over = above, gap = i => (over ? points[i][1] - over.points[i][1] : floor - points[i][1])
    const lean = leansOf(points).map((own, i) => {
      if (!over) return own
      // A cubic stays on one side of another when each of its control points does.
      const third = Math.max(points[i][0] - (points[i - 1] ?? points[i])[0], (points[i + 1] ?? points[i])[0] - points[i][0]) / 3
      const play = third ? Math.max(0, gap(i)) / third : 0
      return Math.min(over.lean[i] + play, Math.max(over.lean[i] - play, own))
    })
    above = { points, lean }
    return draw(points, lean, i => gap(i) < 0.01)
  })
}

/**
 * The same `lines`, without the ones there is no room for: where a line comes within `apart`
 * of the one drawn above it, or of the `floor`, it takes that one's place and is not drawn.
 */
export function clearLayers(lines, floor, apart) {
  const near = apart - 0.01
  let above = null
  return lines.map(points => {
    const over = above
    above = over ? points.map(([x, y], i) => [x, y - over[i][1] < near || floor - y < near ? over[i][1] : y]) : points
    return above
  })
}
