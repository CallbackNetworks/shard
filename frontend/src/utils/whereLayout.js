import { rowsFor } from './whereWork'

// Where every line of the first picture goes (ADR-0185). Pure numbers: the page measures
// words and draws, this decides. The origin is the left edge of the picture.
//
// The right side is set first, since a project's row is as tall as its lines, and the
// stops above it stand as near to the middle of what they hold as there is room for. The
// words lie over the lower left, so a column that would run into them ends above them, and
// a bundle that has to go down past them turns after them.

const TOP = 92, ROW = 25, LABEL = 26, UNIT = 14
const f1 = n => n.toFixed(1)

/** Keep a column in order and in its room, each item as near to where it wants to be. */
function settle(items, top, floor) {
  let at = top
  for (const it of items) { it.y = Math.max(it.want, at); at = it.y + it.h }
  let under = floor
  for (const it of [...items].reverse()) { it.y = Math.min(it.y, under - it.h); under = it.y }
  at = top
  for (const it of items) { if (it.y < at) it.y = at; at = it.y + it.h }
}

/**
 * `words` says how wide things are: `name(row)` and `tail(row)` for a row, `stop(id)` for a
 * stop with its number, `none` for the label over work no stop holds, and `ends(id)` is
 * whether a stop is somebody, so that work under it alone lacks nothing.
 * `plate` is how wide the words in the corner are and `over` where the room above them ends.
 * Null when it does not fit, and the page draws a list instead.
 */
export function layoutWhere(work, { width, height, plate, over, words, open = null, chosen = null }) {
  const low = height - 72
  // A handful of projects in no group stand above the words; anything else beside them.
  const flat = !work.homes && work.rows.length * 26 < over - 20 - TOP, floor = flat ? over - 20 : low, tall = floor - TOP
  const budget = Math.floor((tall - (work.homes ? 50 : 0)) / ROW)
  const isOwned = x => x.row.routes[0].owned
  const rows = rowsFor(work, { budget, open, chosen }).map(r => {
    if (!r.fold || !r.tasks.length || !r.path.length) return { ...r }
    // What is dashed in a group comes last, or thin lines read as one band with holes in it.
    const fold = [...r.fold].sort((a, b) => isOwned(a) - isOwned(b)), whole = fold.filter(x => !isOwned(x)).reduce((n, x) => n + x.tasks.length, 0)
    return { ...r, fold, tasks: fold.flatMap(x => x.tasks), whole }
  })
  // A group somebody opened may run over; the lines give way before the rows do.
  if (rows.length > budget && (open == null || rows.length * 21 > tall)) return null
  const line = rows.length > budget ? tall / (rows.length + 2) : ROW
  const cols = Math.max(0, ...rows.map(r => r.path.length))

  const longest = Math.max(...rows.map(r => words.name(r) + r.sub * 16 + words.tail(r) + 12))
  // One long name does not take the room the lines need to turn in. All of it is in the
  // sentence, and under the pointer.
  const names = width - Math.min(work.homes ? Math.max(330, width * 0.32) : width * 0.46, Math.max(190, longest)), tip = names - UNIT

  const topOf = r => (r.loose ? 'loose' : r.path[0])
  const breaks = rows.map((r, i) => i > 0 && topOf(r) !== topOf(rows[i - 1])), label = rows.findIndex(r => r.loose)
  const need = g => rows.reduce((n, r) => n + Math.max(line, r.tasks.length * g + 9), 0) + (label >= 0 ? LABEL : 0)
  // A few lines can stand further apart than many.
  const most = work.homes && work.total > 24 ? 4 : 6
  let G = most
  while (G > 0.04 && need(G) > tall) G -= G > 0.6 ? 0.1 : 0.02
  if (G >= 2) G = Math.floor(G)
  const spare = Math.max(0, tall - need(G)), splits = breaks.filter(Boolean).length, gap = splits ? Math.min(40, spare / splits) : 0
  const air = Math.min(work.homes ? 10 : 18, (spare - gap * splits) / rows.length)
  // So little that it fits over the words stands in the middle of that room, not at its top.
  const all = need(G) + (air * rows.length) + gap * splits, free = over - 20 - TOP - all
  let y = TOP + (free > 0 ? free * 0.4 : 0)
  rows.forEach((r, i) => {
    if (breaks[i]) y += gap
    if (i === label) y += LABEL
    r.h = Math.max(line, r.tasks.length * G + 9) + air
    r.y = y + r.h / 2
    y += r.h
  })
  const lineOf = (r, k) => Math.round(r.y - (r.tasks.length - 1) / 2 * G) + 0.5 + k * G + (G < 2 && r.whole && k >= r.whole ? 2 : 0)

  // One bundle for each way down to a row. The first way decides where the row stands, and
  // the others come out of the last stop they pass.
  const bundles = rows.filter(r => r.path.length).map(r => {
    const own = r.fold ? r.fold.flatMap(x => x.tasks.map(() => isOwned(x))) : r.tasks.map(() => isOwned(r))
    return { row: r, path: r.path, skip: 0, own }
  })
  for (const r of rows) {
    // What is folded together still comes from everywhere it is filed.
    let skip = 0
    for (const x of r.fold || [r]) {
      for (const way of x.row.routes.slice(1)) {
        if (!way.path.length || !x.tasks.length) continue
        const same = bundles.findLastIndex(b => way.path.every((id, i) => b.path[i] === id))
        const near = same >= 0 ? same : bundles.findLastIndex(b => b.path[0] === way.path[0])
        bundles.splice(near < 0 ? bundles.length : near + 1, 0, { row: r, path: way.path, skip, own: x.tasks.map(() => way.owned) })
      }
      skip += x.tasks.length
    }
  }

  const widest = c => Math.max(0, ...bundles.map(b => (b.path[c] ? words.stop(b.path[c]) : 0)))
  const place = clear => {
    const colX = c => {
      const x = (names - 40) * (c / (cols + 0.12))
      return c === cols - 1 && (clear || (x > plate - 10 && c)) ? Math.max(clear ? 0 : x, plate + Math.max(56, Math.min(200, names - 64 - widest(c) - plate))) : x
    }
    // What a name may take, with enough left after it for the lines to turn in.
    const room = c => (c < cols - 1 ? colX(c + 1) - 60 : names - 84) - colX(c), end = c => (colX(c) < plate + 40 ? over - 26 : floor)
    const slots = []
    for (let c = 0; c < cols; c++) {
      const items = []
      for (const b of bundles) {
        const id = b.path[c] || null, before = items.at(-1)
        // The same stop reached another way is drawn again. Work with no stop here is one
        // group, said to be without one unless whoever it stops at is a person.
        const key = id ? b.path.slice(0, c + 1).join('/') : words.ends(b.path.at(-1)) ? 'past' : 'free'
        if (before && (id || c > 0) && before.key === key) before.bundles.push(b)
        else items.push({ id, key, bundles: [b] })
      }
      for (const it of items) {
        it.free = c === cols - 1 && c > 0 && it.key === 'free'
        it.n = it.bundles.reduce((n, b) => n + b.own.length, 0)
        it.head = it.id || it.free ? LABEL : 0
        const ys = it.bundles.map(b => b.row.y)
        it.mid = (Math.min(...ys) + Math.max(...ys)) / 2
      }
      slots.push(items)
    }
    const size = (it, g) => it.head + Math.max(it.n * g, it.id ? 3 : 0) + (it.head ? 10 : 4)
    let g = most
    const tight = () => slots.some((items, c) => items.reduce((n, it) => n + size(it, g), 0) > end(c) - TOP + 8)
    while (g > 0.03 && tight()) g -= g > 0.4 ? 0.05 : 0.02
    return { colX, room, end, slots, size, fits: !tight(), g: g >= 3 ? Math.floor(g) : g }
  }
  let best = null
  if (cols) {
    best = place(false)
    if ((!best.fits || best.g < 0.35) && cols > 1) { const other = place(true); if (other.room(cols - 1) >= 110 && other.g > best.g) best = other }
    if (!best.fits || best.room(cols - 1) < 60) return null
  }

  const stops = [], strands = []
  if (best) {
    const { colX, room, end, slots, size, g } = best
    slots.forEach((items, c) => {
      const floorHere = end(c)
      for (const it of items) { it.h = size(it, g); it.want = (floorHere < floor && free <= 0 ? TOP + (it.mid - TOP) / tall * (floorHere - TOP) : it.mid) - it.h / 2 - it.head / 2 }
      settle(items, TOP - 8, floorHere)
      // Every line in a column turns at the same place, after the longest name in it, or
      // one that turns early runs through the name under it.
      const w = Math.min(room(c), Math.max(170, widest(c), items.some(it => it.free) ? words.none : 0)), named = new Map()
      for (const it of items) {
        it.w = w
        let ly = Math.round(it.y + it.head) + 0.5
        for (const b of it.bundles) { (b.ys ||= [])[c] = ly; ly += b.own.length * g }
        const nth = named.get(it.key) || 0
        named.set(it.key, nth + 1)
        if (it.id || it.free) stops.push({ key: `${c}:${it.key}:${nth}`, id: it.id, x: colX(c), y: it.y, w: it.w, bundles: it.bundles.map(({ row, path }) => ({ row, path })), split: it.bundles.length > 1 })
      }
    })
    const past = c => colX(c) < plate && (c + 1 < cols ? colX(c + 1) > plate && slots[c + 1].some(it => it.y + it.h > over - 14) : tip > plate && bundles.some(b => b.row.y > over - 14) && (colX(c) + 170 + tip) / 2 < plate + 20)
    const turn = slots.map((_, c) => (past(c) ? plate - (c + 1 < cols ? 24 : 30) : 0))
    for (const b of bundles) {
      let solid = '', dashed = ['', '', '']
      b.own.forEach((owned, k) => {
        let d = '', px = 0, py = 0
        for (let c = 0; c < cols; c++) {
          const it = slots[c].find(x => x.bundles.includes(b)), yy = b.ys[c] + k * g, x0 = colX(c), mx = (px + x0) / 2
          d += d ? `C${f1(mx)} ${f1(py)} ${f1(mx)} ${f1(yy)} ${f1(x0)} ${f1(yy)}` : `M${f1(x0)} ${f1(yy)}`
          px = Math.max(x0 + it.w, turn[c])
          py = yy
          d += `H${f1(px)}`
        }
        const yl = lineOf(b.row, b.skip + k), mx = (px + tip - 16) / 2, out = `C${f1(mx)} ${f1(py)} ${f1(mx)} ${f1(yl)} ${f1(tip - 16)} ${f1(yl)}H${f1(tip)}`
        solid += owned ? d : d + out
        // Close together, dashes in step make rungs of a ladder.
        if (owned) dashed[g < 3 ? (k * 2) % 3 : 0] += `M${f1(px)} ${f1(py)}${out}`
      })
      if (b.own.length) strands.push({ key: `${b.path.join('/')}:${strands.length}`, row: b.row, path: b.path, d: solid, dashed: dashed.filter(Boolean) })
    }
  }

  // What nothing holds comes out of nowhere.
  const from = work.homes ? Math.max(names - 250, plate + 40) : flat ? 0 : plate + 64
  return {
    names, tip, gap: G, pitch: best?.g || G, flat, stops, strands,
    rows: rows.map(r => ({
      ...r, key: r.fold ? `${r.idle ? 'idle' : 'rest'}:${r.path.join('/')}` : r.row.id,
      ends: r.tasks.map((task, k) => ({ y: lineOf(r, k), late: task.late != null, failed: task.failed })),
      from: r.path.length ? null : from,
    })),
    // Over the lines, or over the names when there is nothing to draw.
    label: label >= 0 ? { x: rows.some(r => r.loose && r.tasks.length) ? from : names, y: rows[label].y - rows[label].h / 2 - 22 } : null,
  }
}

/**
 * The same rows for a list, where a row stands under every stop it is filed under. Each
 * comes with the stops that have to be named above it, and `copy` counts a row that has
 * been seen before.
 */
export function listRows(work, { open = null, chosen = null } = {}) {
  const rows = rowsFor(work, { open, chosen, directFirst: true })
  for (const r of [...rows]) {
    for (const way of r.fold ? [] : r.row.routes.slice(1)) {
      if (!r.tasks.length || !way.path.length) continue
      const key = way.path.join('/')
      let at = rows.findIndex(x => x.path.join('/') === key)
      if (at < 0) { const last = rows.findLastIndex(x => x.path[0] === way.path[0]); at = last < 0 ? rows.findLastIndex(x => x.path.length) + 1 : last + 1 }
      rows.splice(at, 0, { ...r, sub: 0, path: way.path, owned: way.owned, again: true })
    }
  }
  const named = new Set(), seen = new Map()
  return rows.map(r => {
    const stops = r.path.map((id, i) => ({ id, key: r.path.slice(0, i + 1).join('/') })).filter(x => !named.has(x.key) && named.add(x.key))
    const id = r.fold ? null : r.row.id, copy = seen.get(id) || 0
    if (id) seen.set(id, copy + 1)
    const key = `${r.path.join('/')}:${r.fold ? (r.idle ? 'idle' : 'rest') : id}`
    return { ...r, stops, copy, key, loose: r.loose && !r.path.length, owned: r.again ? r.owned : !r.fold && r.row.routes[0].owned }
  })
}
