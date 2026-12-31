import { hasNodeRole } from '../constants/nodeRoles'
import { daysLate } from './whereWork'
import { isOpen, nextUpReason } from './workUnits'

// What waits for what (ADR-0185): `depends_on` read as chains of tasks, and those chains
// set out on a page.
//
// A task waits while the one before it is not done. A failed one still holds up what comes
// after it, because nothing it was for has happened, so it stays in the chain and says so.

const push = (map, key, value) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]) }

/**
 * `keep`, when given, is a set of project ids: whole chains that touch one of them stay,
 * because half a chain would hide the reason a task is waiting.
 *
 * A node may say `unshared: {waits_for, waited_by}`, numbers standing for tasks that a share
 * link does not show (ADR-0202). They are counted and are no rows: `needs` and `needed` say
 * which ones a task, and everything before or after it, waits across the edge of the link.
 */
export function readWaits(slice, typeByKey, { now = new Date(), keep = null } = {}) {
  const nodes = new Map((slice?.nodes || []).map(n => [n.id, n]))
  const isTask = n => hasNodeRole(typeByKey.get(n?.type), 'task')
  const above = new Map(), pairs = []
  for (const e of slice?.edges || []) {
    if (e.rel_type === 'contains') { const p = nodes.get(e.source_id); if (p) push(above, e.target_id, p) }
    else if (e.rel_type === 'depends_on') pairs.push([nodes.get(e.target_id), nodes.get(e.source_id)])
  }
  const holds = n => hasNodeRole(typeByKey.get(n?.type), 'container') && n.type !== 'goal'
  // The container a task is a row in, by way of its parent tasks, and the project that is in.
  const homeOf = (id, seen = new Set()) => {
    if (seen.has(id)) return null
    seen.add(id)
    const up = above.get(id) || [], own = up.find(p => p.type === 'project') || up.find(holds)
    if (own) return own
    for (const p of up) { const hit = isTask(p) && homeOf(p.id, seen); if (hit) return hit }
    return null
  }
  const projectOf = (n, seen = new Set()) => {
    if (!n || seen.has(n.id)) return null
    if (n.type === 'project') return n
    seen.add(n.id)
    for (const p of above.get(n.id) || []) { const hit = holds(p) && projectOf(p, seen); if (hit) return hit }
    return null
  }
  const tasks = new Map(), next = new Map(), prev = new Map()
  const take = n => {
    if (!tasks.has(n.id)) {
      const home = homeOf(n.id), project = projectOf(home), reason = nextUpReason(n, now)
      tasks.set(n.id, {
        id: n.id, title: n.title, failed: n.status === 'failed',
        late: daysLate({ reason, due_date: n.due_date }, now),
        project: project && { id: project.id, name: project.title },
        // Where `taskHref` opens it: the page of whatever has it as a row.
        project_id: project?.id || null,
        nested: !!home && home.id !== project?.id,
        held_in: home && { id: home.id, type: home.type },
        needs: isOpen(n) ? n.unshared?.waits_for || [] : [], needed: n.unshared?.waited_by || [],
      })
    }
  }
  const reaches = (from, to, seen = new Set()) => from === to || (next.get(from) || []).some(id => !seen.has(id) && (seen.add(id), reaches(id, to, seen)))
  const up = id => { const p = projectOf(homeOf(id)); return !p || (p.status || 'active') === 'active' }
  for (const [first, then] of pairs) {
    if (!isTask(first) || !isTask(then) || first.status === 'done' || !isOpen(then)) continue
    if (!up(first.id) || !up(then.id)) continue
    // Nothing stops two tasks from being made to wait for each other. Drawn as it is that
    // has no beginning, so the edge that closes the ring is left out.
    if ((next.get(first.id) || []).includes(then.id) || reaches(then.id, first.id)) continue
    take(first); take(then)
    push(next, first.id, then.id); push(prev, then.id, first.id)
  }
  for (const n of nodes.values()) {
    if (!isTask(n) || n.status === 'done' || !up(n.id)) continue
    if ((isOpen(n) && n.unshared?.waits_for?.length) || n.unshared?.waited_by?.length) take(n)
  }
  const far = (map, id, got = new Set()) => { for (const x of map.get(id) || []) if (!got.has(x)) { got.add(x); far(map, x, got) } return got }
  const memo = map => { const kept = new Map(); return id => { if (!kept.has(id)) kept.set(id, far(map, id)); return kept.get(id) } }
  const after = memo(next), before = memo(prev)
  const across = (which, id, others) => new Set([id, ...others].flatMap(x => tasks.get(x)[which]))
  const needs = id => across('needs', id, before(id)), needed = id => across('needed', id, after(id))
  const held = id => after(id).size + needed(id).size
  const byWeight = (a, b) => held(b) - held(a) || (tasks.get(b).late || 0) - (tasks.get(a).late || 0) || tasks.get(a).title.localeCompare(tasks.get(b).title)
  let first = [...tasks.keys()].filter(id => !prev.has(id)).sort(byWeight)

  // A chain is everything that hangs together, named after its heaviest beginning.
  const chainOf = new Map()
  const spread = (id, key) => { if (chainOf.has(id)) return; chainOf.set(id, key); for (const x of [...(next.get(id) || []), ...(prev.get(id) || [])]) spread(x, key) }
  first.forEach(id => spread(id, id))
  if (keep) {
    const wanted = new Set([...tasks.values()].filter(task => keep.has(task.project?.id)).map(task => chainOf.get(task.id)))
    for (const id of [...tasks.keys()]) if (!wanted.has(chainOf.get(id))) tasks.delete(id)
    first = first.filter(id => tasks.has(id))
  }
  const depth = new Map()
  const depthOf = id => { if (!depth.has(id)) depth.set(id, prev.has(id) ? 1 + Math.max(...prev.get(id).map(depthOf)) : 0); return depth.get(id) }
  return {
    tasks, first, after, before, needs, needed, depthOf,
    next: id => next.get(id) || [],
    prev: id => prev.get(id) || [],
    chainOf: id => chainOf.get(id),
    chains: [...new Set(first.map(id => chainOf.get(id)))],
    // Finishing this one alone sets these free.
    frees: id => (next.get(id) || []).filter(x => prev.get(x).length === 1 && !tasks.get(x).needs.length),
  }
}

/** In reading order for a list: each task under the first one it waits for, once. */
export function waitList(waits) {
  const seen = new Set(), out = []
  const put = (id, depth, parent) => {
    if (seen.has(id)) return
    seen.add(id)
    const kids = waits.next(id)
    out.push({ id, depth, parent, also: kids.filter(x => seen.has(x)) })
    kids.forEach(x => put(x, depth + 1, id))
  }
  waits.first.forEach(id => put(id, 0, null))
  return out
}

const mean = (list, f) => list.reduce((n, x) => n + f(x), 0) / list.length
const middle = x => x.y + x.h / 2

/**
 * The chains set out on a page, a line for each task that waits.
 *
 * Whole chains, the one holding up the most first: each is laid out on its own and then
 * set where there is room, over the words or beside them. What does not fit is counted in
 * `left`, and `page` 1, 2 and so on bring the rest, until there is none. `heights` is how tall each task's words are at `col.name`
 * wide, which only a browser can say.
 */
export function layoutWaits(waits, { heights, col, top = 88, floor, over, plate, page = 0, chosen = null }) {
  const { gap: G, name: NW, step: CW, count: cols, slots, big, mid } = col
  const deep = id => [id, ...waits.after(id)]
  const lay = (key, pad) => {
    const nodes = new Map(), passes = [], columns = Array.from({ length: cols }, () => [])
    const visit = id => {
      if (nodes.has(id)) return
      const kids = [...waits.next(id)].sort((a, b) => waits.depthOf(a) - waits.depthOf(b) || waits.after(b).size - waits.after(a).size)
      const lines = kids.flatMap(kid => deep(kid).map(x => `${kid} ${x}`)), head = heights.get(id) + 7
      const it = { id, c: waits.depthOf(id), head, h: head + (lines.length ? (lines.length - 1) * G + 8 : 0) + pad, lines, from: [], to: [] }
      nodes.set(id, it)
      columns[it.c].push(it)
      for (const kid of kids) {
        const carry = deep(kid)
        let from = it
        visit(kid)
        const end = nodes.get(kid)
        // Room is kept in every column a line passes through, so it never crosses a name.
        for (let c = it.c + 1; c < end.c; c++) {
          const pass = { pass: true, c, h: carry.length * G + 8 + pad, lines: carry.map(x => `${kid} ${x}`), from: [from], to: [] }
          from.to.push(pass)
          columns[c].push(pass)
          from = pass
        }
        passes.push({ from, to: end, start: it, carry, kid })
        from.to.push(end)
        end.from.push(from)
      }
    }
    waits.first.filter(id => waits.chainOf(id) === key).forEach(visit)
    columns.forEach(list => { let y = 0; list.forEach(x => { x.y = y; y += x.h + 10 }) })
    for (let n = 0; n < 9; n++) {
      for (const c of n % 2 ? [...columns.keys()] : [...columns.keys()].reverse()) {
        const list = columns[c]
        list.forEach(x => { const near = n % 2 ? (x.from.length ? x.from : x.to) : (x.to.length ? x.to : x.from); x.want = (near.length ? mean(near, middle) : middle(x)) - x.h / 2 })
        let at = -1e6
        for (const x of list) { x.y = Math.max(x.want, at); at = x.y + x.h + 8 }
      }
    }
    const flat = columns.flat(), y0 = Math.min(...flat.map(x => x.y))
    flat.forEach(x => { x.y -= y0 })
    return { key, nodes, passes, flat, w: Math.max(...flat.map(x => x.c)) + 1, h: Math.max(...flat.map(x => x.y + x.h)) }
  }
  const floorOf = c => (c * CW < plate + 20 ? over - 20 : floor)
  const low = cs => Math.min(...cs.map(floorOf))
  const pack = (keys, pad) => {
    const sky = Array(slots).fill(top), set = []
    for (const key of keys) {
      const block = lay(key, pad)
      let best = null
      for (let o = 0; o + block.w <= sky.length; o++) {
        const cs = Array.from({ length: block.w }, (_, c) => c + o), y = Math.max(...cs.map(c => sky[c]))
        if (y + block.h <= low(cs) && (!best || y < best.y - 30)) best = { o, y, cs }
      }
      if (!best) {
        if (set.length) continue
        best = { o: 0, y: top, cs: Array.from({ length: Math.min(block.w, sky.length) }, (_, c) => c) }
      }
      best.cs.forEach(c => { sky[c] = best.y + block.h + 30 })
      set.push({ ...block, ...best })
    }
    return set
  }
  // As airy as still lets every chain in, or as many as there is room for.
  const airy = keys => { let set; for (const pad of [46, 34, 24, 16, 10]) { set = pack(keys, pad); if (set.length === keys.length && set.every(b => b.y + b.h <= low(b.cs))) break } return set }
  const has = (set, key) => set.some(b => b.key === key)
  // One that is too long or too tall for the page at all is read as a list instead.
  if (waits.chains.some(key => pack([key], 10).some(b => b.w > cols || b.y + b.h > low(b.cs)))) return null
  let set = airy(waits.chains)
  const seen = new Set(set.map(b => b.key))
  for (let n = 0; n < page && seen.size < waits.chains.length; n++) {
    // The next ones first, and what was on screen before fills the room they leave.
    set = airy([...waits.chains.filter(key => !seen.has(key)), ...waits.chains.filter(key => seen.has(key))])
    set.forEach(b => seen.add(b.key))
  }
  const wanted = chosen && waits.chainOf(chosen)
  if (wanted && !has(set, wanted)) set = airy([wanted, ...waits.chains.filter(key => key !== wanted)])

  // With so few that all of them fit over the words, the last one stands beside them, or
  // that side of the page is bare.
  const right = Math.ceil((plate + 20) / CW), end = set.at(-1)
  if (set.length > 1 && set.every(b => b.o * CW < plate + 20) && right + end.w <= slots && over - 20 + end.h <= floor) {
    Object.assign(end, { o: right, cs: Array.from({ length: end.w }, (_, c) => c + right) })
  }

  // The blocks share what room is left, down to the words or beside them to the floor.
  const beside = set.filter(b => b.o * CW >= plate + 20 && b !== set[0]), above = set.filter(b => !beside.includes(b))
  if (above.length > 1) {
    const last = above.at(-1), add = (over - 20 - (last.y + last.h)) / (above.length - 1)
    if (add > 0) above.forEach((b, i) => { b.y += Math.min(add, 60) * i })
  }
  if (beside.length) {
    const y0 = Math.max(over - 20, ...above.filter(b => b.o + b.w > beside[0].o).map(b => b.y + b.h + 24))
    const free = floor - y0 - beside.reduce((n, b) => n + b.h, 0), gap = free / (beside.length + (beside.length > 1 ? -1 : 1))
    if (free >= 0) { let y = beside.length > 1 ? y0 : y0 + gap; beside.forEach(b => { b.y = y; y += b.h + Math.max(0, gap) }) }
  }
  // One alone stands about the middle of its room, not at the top of it.
  if (above.length === 1) set[0].y = Math.max(top, top + (low(set[0].cs) - top - set[0].h) * 0.45)

  const nodes = [], strands = []
  for (const b of set) {
    b.flat.forEach(x => { x.y += b.y; x.c += b.o })
    for (const x of [...b.nodes.values()].sort((a, c) => a.c - c.c || a.y - c.y)) nodes.push({ id: x.id, x: x.c * CW, y: x.y })
  }
  const lineY = (x, id, kid) => Math.round(x.y + (x.pass ? 4 : x.head)) + 0.5 + Math.max(0, kid ? x.lines.indexOf(`${kid} ${id}`) : x.lines.findIndex(line => line.endsWith(` ${id}`))) * G
  const bend = (a, b, id, kid) => {
    const x0 = a.c * CW + NW, last = b.id === id, x1 = b.c * CW - (last ? 12 : 0), y0 = lineY(a, id, kid), y1 = last ? Math.round(b.y + (big ? 13 : mid ? 11 : 10)) + 0.5 : lineY(b, id, b.pass && kid), mx = (x0 + x1) / 2
    return { d: `M${f1(a.c * CW)} ${f1(y0)}H${f1(x0)}C${f1(mx)} ${f1(y0)} ${f1(mx)} ${f1(y1)} ${f1(x1)} ${f1(y1)}`, end: last ? { x: x1, y: y1 } : null }
  }
  for (const { from, to, start, carry, kid } of set.flatMap(b => b.passes)) {
    for (const id of carry) {
      let a = from, b = to
      const bits = [bend(a, b, id, kid)]
      while (a.pass) { b = a; a = a.from[0]; bits.push(bend(a, b, id, kid)) }
      strands.push({ id, from: start.id, to: to.id, d: bits.map(bit => bit.d).join(''), end: bits[0].end })
    }
  }
  const shown = new Set(nodes.map(x => x.id))
  return { nodes, strands, left: [...waits.tasks.keys()].filter(id => !shown.has(id) && !seen.has(waits.chainOf(id)) && waits.prev(id).length).length, start: waits.first.find(id => shown.has(id)) }
}

/** More steps than this one after another and the names beside each other are not readable. */
export const STEPS = 6

/**
 * How wide a task's words and a step between two are, before their height is known. Null
 * when a chain has more steps than can stand side by side.
 */
export function waitColumns(waits, width) {
  const count = Math.max(0, ...[...waits.tasks.keys()].map(waits.depthOf)) + 1
  if (count > STEPS) return null
  // With a fourth column there is a place beside the words for a second chain.
  const slots = Math.max(count, waits.chains.length > 1 && width >= 980 ? 4 : 3)
  const step = width / slots, big = waits.tasks.size < 6, mid = !big && width >= 1310
  return { count, slots, step, big, mid, gap: big || mid ? 6 : 4, name: Math.min(big || mid ? 330 : 268, step - 56) }
}

const f1 = n => n.toFixed(1)
