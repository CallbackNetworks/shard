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

/** A path through `points` (`[x, y]`, left to right). */
export function softLine(points) {
  if (!points.length) return ''
  if (points.length < 3) return points.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('')
  const lean = leansOf(points)
  let path = `M${f(points[0][0])} ${f(points[0][1])}`
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], third = (x1 - x0) / 3
    path += `C${f(x0 + third)} ${f(y0 + lean[i] * third)} ${f(x1 - third)} ${f(y1 - lean[i + 1] * third)} ${f(x1)} ${f(y1)}`
  }
  return path
}
