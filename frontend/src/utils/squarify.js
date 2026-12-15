/**
 * Squarified treemap layout (Bruls, Huizing & van Wijk, 2000): items are laid out in
 * rows along the shorter side of what is left, and a row takes one more item only while
 * that keeps its worst aspect ratio from getting worse — so cells come out near square
 * and a label has room, instead of the slivers a slice-and-dice layout makes.
 *
 * `items` are `{ value, ... }`; returns `{ item, x, y, w, h }` per item with a positive
 * value, largest first, filling `rect` exactly.
 */
export function squarify(items, rect) {
  const live = items.filter(i => i.value > 0).sort((a, b) => b.value - a.value)
  const total = live.reduce((n, i) => n + i.value, 0)
  if (!total || rect.w <= 0 || rect.h <= 0) return []
  const scale = (rect.w * rect.h) / total
  const nodes = live.map(item => ({ item, a: item.value * scale }))
  const out = []
  let { x, y, w, h } = rect

  const worst = (row, side) => {
    const sum = row.reduce((n, r) => n + r.a, 0)
    const max = Math.max(...row.map(r => r.a)), min = Math.min(...row.map(r => r.a))
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min))
  }
  const place = row => {
    const sum = row.reduce((n, r) => n + r.a, 0)
    if (w >= h) {
      const cw = sum / h
      let yy = y
      for (const r of row) { const rh = r.a / cw; out.push({ item: r.item, x, y: yy, w: cw, h: rh }); yy += rh }
      x += cw; w -= cw
    } else {
      const rh = sum / w
      let xx = x
      for (const r of row) { const rw = r.a / rh; out.push({ item: r.item, x: xx, y, w: rw, h: rh }); xx += rw }
      y += rh; h -= rh
    }
  }

  let row = []
  for (let i = 0; i < nodes.length;) {
    const side = Math.min(w, h)
    if (!row.length || worst([...row, nodes[i]], side) <= worst(row, side)) { row.push(nodes[i]); i++ } else { place(row); row = [] }
  }
  if (row.length) place(row)
  return out
}
