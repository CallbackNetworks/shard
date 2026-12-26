import { hasNodeRole } from '../constants/nodeRoles'
import { foldTasks } from './workUnits'
import { calendarDays } from './overdue'

// Where the work is (ADR-0185): the raw graph slice read as places, and every unfinished
// task in exactly one of them.
//
// A place is a container: a project, or something above projects (an organization, a
// persona, a layer somebody made up). Two relations lead to one and they are not merged
// (ADR-0078): `contains` is where a thing is filed, `owns` is whose it is. Both are drawn,
// and one that is only owned says so. A goal keeps score and holds nobody's work
// (`projectGroups.ownerOf`), so it is a place only while the app is focused on it.
//
// Counting is not done here. A task stands for everything under it, and `foldTasks` says
// whether it is open, late or failed (ADR-0183), so a number here is the number the
// Overview and the project page have.

const GOAL = 'goal'
/** The row for tasks that no container holds at all. */
export const INBOX = 'inbox'
/** Types that are never somebody's property on this page: they are who the work is with. */
const PEOPLE = new Set(['identity', 'organization'])

const push = (map, key, value) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]) }

/** Days late, at least one, or null: the same reading as the Overview's reason label. */
export const daysLate = (unit, now) => (unit.reason === 'overdue' ? Math.max(1, -calendarDays(unit.reasonDate ?? unit.due_date, now)) : null)

/**
 * The slice as places. Returns
 * - `rows`: every place that has tasks of its own or is a project, each with `routes`, the
 *   ways down to it from the top. The first route is where it is drawn.
 * - `places`: id -> place, for everything a row's routes pass through and the rows.
 */
export function readWork(slice, typeByKey, { now = new Date(), focusId = null } = {}) {
  const nodes = new Map((slice?.nodes || []).map(n => [n.id, n]))
  const holds = n => hasNodeRole(typeByKey.get(n.type), 'container')
  const isTask = n => hasNodeRole(typeByKey.get(n.type), 'task')
  const above = new Map(), owners = new Map()
  for (const e of slice?.edges || []) {
    const from = nodes.get(e.source_id), to = nodes.get(e.target_id)
    if (!from || !to) continue
    if (e.rel_type === 'contains') push(above, to.id, from)
    else if (e.rel_type === 'owns' && !PEOPLE.has(to.type) && to.type !== GOAL) push(owners, to.id, from)
  }
  const parents = n => above.get(n.id) || []

  // An archived project is put away with what only it holds, unless it is inside one that
  // is not: the Overview counts everything under an active project, and this page counts
  // the same tasks.
  const standing = new Map()
  function stands(n) {
    if (standing.has(n.id)) return standing.get(n.id)
    standing.set(n.id, false)
    let ok = holds(n) && (n.type !== GOAL || n.id === focusId)
    if (ok && n.type === 'project') ok = (n.status || 'active') === 'active' || parents(n).some(p => stands(p) && within(p))
    else if (ok) {
      const up = parents(n).filter(p => holds(p) && p.type !== GOAL)
      ok = !up.length || up.some(stands)
    }
    standing.set(n.id, ok)
    return ok
  }

  const places = new Map()
  const placeOf = n => {
    let p = places.get(n.id)
    if (!p) places.set(n.id, p = { id: n.id, type: n.type, name: n.title, project: n.type === 'project', inside: null, tasks: [], total: 0, failed: 0, failedClosed: 0, decisions: 0, kids: [], routes: [], goals: parents(n).filter(x => x.type === GOAL).map(x => x.title) })
    return p
  }

  // The ways down to a place: solid ones are `contains`, and the last step of one that is
  // only owned is `owned`. A project inside a project comes down with that project.
  const known = new Map()
  const holdersOf = n => [
    ...parents(n).filter(stands).map(node => ({ node, owned: false })),
    ...(owners.get(n.id) || []).filter(stands).map(node => ({ node, owned: true })),
  ]
  // The project a place is in, itself included. The focus is the top of the page whatever
  // it is, so nothing is above it.
  function within(n, seen = new Set()) {
    if (n.id === focusId) return null
    if (n.type === 'project') return n
    if (seen.has(n.id)) return null
    seen.add(n.id)
    for (const p of parents(n)) if (stands(p)) { const hit = within(p, seen); if (hit) return hit }
    return null
  }
  const ways = (n, seen = new Set()) => {
    if (known.has(n.id)) return known.get(n.id)
    if (seen.has(n.id)) return []
    const under = new Set(seen).add(n.id), got = []
    for (const { node, owned } of holdersOf(n)) {
      if (under.has(node.id)) continue
      const passes = !within(node)
      for (const way of ways(node, under)) got.push(passes ? { path: [...way.path, node.id], owned } : { path: way.path, owned: way.owned })
    }
    // Filed under a persona and under the organization that persona is in is one place, not
    // two; so is owned by the persona it is also filed under.
    const said = new Set(), once = got.filter(way => {
      const key = way.path.join('/')
      if (said.has(key) || got.some(other => other !== way && other.path.length > way.path.length && other.path.slice(0, -1).includes(way.path.at(-1)))) return false
      said.add(key)
      return true
    }).sort((a, b) => a.owned - b.owned)
    const list = once.length ? once : [{ path: [], owned: false }]
    if (!seen.size) known.set(n.id, list)
    return list
  }

  // Tasks, each once, in the first place that holds it.
  const tasks = [], homeOf = new Map()
  for (const n of nodes.values()) {
    if (!isTask(n)) continue
    const up = parents(n), over = up.find(isTask), home = up.find(p => holds(p) && stands(p))
    if (!over && !home && up.some(p => holds(p) && p.type !== GOAL)) continue // put away with its project
    homeOf.set(n.id, home?.id || null)
    tasks.push({ id: n.id, title: n.title, status: n.status, priority: n.priority, due_date: n.due_date, parent_id: over?.id || null })
  }
  const inbox = { id: INBOX, type: INBOX, name: '', project: false, inside: null, tasks: [], total: 0, failed: 0, failedClosed: 0, decisions: 0, kids: [], routes: [{ path: [], owned: false }], goals: [] }
  const reach = new Map()
  for (const unit of foldTasks(tasks, now)) {
    // Its parent went away with an archived project, or is one of the tasks of one.
    if (unit.parent_id) continue
    const home = homeOf.get(unit.id), place = home ? placeOf(nodes.get(home)) : inbox
    place.total += 1
    if (unit.reason === 'failed') { place.failed += 1; if (!unit.open) place.failedClosed += 1 }
    if (unit.open) {
      const task = { id: unit.id, title: unit.title, late: daysLate(unit, now), failed: unit.reason === 'failed' }
      place.tasks.push(task)
      reach.set(unit.id, task)
    }
  }
  for (const n of nodes.values()) {
    if (n.type === 'decision') { const home = parents(n).find(p => holds(p) && stands(p)); if (home) placeOf(home).decisions += 1 }
  }

  // Then the places themselves: every project, and anything else that holds tasks.
  const rows = []
  for (const n of nodes.values()) {
    if (!holds(n) || !stands(n)) continue
    const project = within(n)
    if (n.type !== 'project' && !project && !places.get(n.id)?.tasks.length && !places.get(n.id)?.failed) continue
    const place = placeOf(n), all = ways(n)
    if (n.status === 'archived' && !place.tasks.length) continue
    // What a layer above projects holds itself is one more stop past it.
    const direct = !project
    let routes = direct ? all.map(way => ({ path: [...way.path, n.id], owned: false })) : all
    if (focusId) routes = routes.flatMap(way => { const i = way.path.indexOf(focusId); return i < 0 ? [] : [{ ...way, path: way.path.slice(i) }] })
    if (!routes.length) continue
    place.inside = (project && holdersOf(n).find(h => !h.owned && within(h.node))?.node.id) || null
    place.routes = routes
    place.direct = direct
    rows.push(place)
  }
  if (!focusId && (inbox.tasks.length || inbox.failed)) rows.push(inbox)
  for (const place of rows) {
    // A project inside another that is not on the page stands on its own.
    if (place.inside && !rows.includes(places.get(place.inside))) place.inside = null
    if (place.inside) places.get(place.inside).kids.push(place)
    for (const way of place.routes) for (const id of way.path) placeOf(nodes.get(id))
  }
  // A container in a project is there for the work in it, however far down.
  const worth = place => place.project || place.direct || place.total > 0 || place.kids.some(worth)
  for (const place of places.values()) place.kids = place.kids.filter(worth)
  // Whoever or whatever a project can be put under: what stands above projects, work or not.
  const holders = [...nodes.values()].filter(n => holds(n) && n.type !== GOAL && n.status !== 'archived' && stands(n) && !within(n))
    .map(n => ({ id: n.id, type: n.type, name: n.title })).sort((a, b) => a.name.localeCompare(b.name))
  return new Work(rows.filter(place => place.id === INBOX || worth(place)), places, holders)
}

/** What the page asks of the places. Everything here counts the same tasks the lines draw. */
class Work {
  constructor(rows, places, holders) {
    this.holders = holders
    this.rows = rows
    this.places = places
    this.byId = new Map(rows.map(r => [r.id, r]))
    this.homes = rows.some(r => r.routes[0].path.length)
    this.projects = rows.filter(r => r.project)
    this.total = rows.reduce((n, r) => n + r.tasks.length, 0)
    this.outside = rows.filter(r => !r.project && !r.inside).reduce((n, r) => n + r.tasks.length, 0)
    this.twice = rows.filter(r => r.routes.length > 1).reduce((n, r) => n + r.tasks.length, 0)
    this.through = new Map()
    for (const row of rows) for (const id of new Set(row.routes.flatMap(way => way.path))) push(this.through, id, row)
  }

  has(id) { return this.byId.has(id) || this.through.has(id) }
  /** Whether this is something above projects, rather than a row of its own. */
  isStation(id) { return this.through.has(id) }
  place(id) { return id === INBOX ? this.byId.get(id) : this.places.get(id) }

  /** The rows a place is over: those a route passes through, or itself and what is inside it. */
  rowsUnder(id) {
    if (this.through.has(id)) return this.through.get(id)
    const out = [], go = row => { if (!out.includes(row)) { out.push(row); row.kids.forEach(go) } }
    if (this.byId.has(id)) go(this.byId.get(id))
    return out
  }

  /** Every unfinished task under a place, each once. */
  under(id) { return this.rowsUnder(id).flatMap(row => row.tasks) }

  /** The tops: each organization or persona nothing holds, and each row that is on its own. */
  tops() {
    const ids = new Set()
    for (const row of this.rows) for (const way of row.routes) if (way.path.length) ids.add(way.path[0]); else if (!row.inside) ids.add(row.id)
    return [...ids].map(id => ({ id, count: this.under(id).length })).sort((a, b) => b.count - a.count)
  }

  /** The stops right under one, on any route: who holds most of an organization's work. */
  nextUnder(id) {
    const ids = new Set()
    for (const row of this.through.get(id) || []) {
      for (const { path } of row.routes) {
        const i = path.indexOf(id)
        if (i >= 0) ids.add(path[i + 1] ?? row.id)
      }
    }
    ids.delete(id)
    return [...ids].filter(x => !this.byId.get(x)?.inside).map(x => ({ id: x, station: this.isStation(x), count: this.under(x).length })).sort((a, b) => b.count - a.count)
  }
}

export const lateOf = tasks => tasks.filter(task => task.late != null).length
export const oldestOf = tasks => tasks.reduce((most, task) => Math.max(most, task.late || 0), 0)

/**
 * The rows in drawing order, no more than `budget` of them. Rows with nothing unfinished
 * share one line, and so do the smallest of a group when there are too many; the group in
 * `open` is left as it is, and the chosen row never disappears into a fold.
 */
export function rowsFor(work, { budget = Infinity, open = null, chosen = null, directFirst = false } = {}) {
  const groups = []
  const at = path => {
    const key = path.join('/')
    let group = groups.find(g => g.key === key)
    if (!group) groups.push(group = { key, path, list: [] })
    return group.list
  }
  const weight = new Map()
  const heavy = id => { if (!weight.has(id)) weight.set(id, work.under(id).length); return weight.get(id) }
  const name = id => work.place(id).name || ''
  const put = (row, sub = 0) => {
    at(row.routes[0].path).push({ row, sub, path: row.routes[0].path, tasks: row.tasks, loose: work.homes && !row.routes[0].path.length })
    for (const kid of [...row.kids].sort((a, b) => heavy(b.id) - heavy(a.id))) if (kid.routes[0].path.join('/') === row.routes[0].path.join('/')) put(kid, sub + 1)
  }
  // Heaviest first at every step down, so a group is where its weight puts it.
  const alone = work.rows.filter(row => !row.inside || work.byId.get(row.inside).routes[0].path.join('/') !== row.routes[0].path.join('/'))
  const visit = (rows, depth) => {
    const here = new Map()
    for (const row of rows) push(here, row.routes[0].path[depth] ?? '', row)
    const own = here.get('') || []
    here.delete('')
    const projects = () => own.sort((a, b) => heavy(b.id) * !b.direct - heavy(a.id) * !a.direct || name(a.id).localeCompare(name(b.id))).forEach(row => put(row))
    const items = [...here].map(([id, list]) => ({ id, list })).sort((a, b) => heavy(b.id) - heavy(a.id) || name(a.id).localeCompare(name(b.id)))
    if (directFirst && depth) projects()
    items.forEach(({ list }) => visit(list, depth + 1))
    if (!directFirst || !depth) projects()
  }
  visit(alone, 0)

  const opened = group => open != null && (group.path.at(-1) || 'loose') === open
  for (const group of groups) {
    if (opened(group)) continue
    const idle = group.list.filter(r => !r.tasks.length && !r.row.failed && r.row.id !== chosen)
    if (idle.length > 1) group.list = [...group.list.filter(r => !idle.includes(r)), { fold: idle, idle: true, sub: 0, path: group.path, loose: idle[0].loose, tasks: [] }]
  }
  let count = groups.reduce((n, g) => n + g.list.length, 0)
  while (count > budget) {
    const longest = [...groups].sort((a, b) => b.list.length - a.list.length)
    const group = longest.find(g => g.list.length > 2 && !opened(g))
    if (!group) break
    const last = group.list.at(-1), rest = last.fold ? [...last.fold, group.list.at(-2)] : [last, group.list.at(-2)], keep = group.list.slice(0, -2)
    const pin = rest.find(r => r.row?.id === chosen)
    if (pin) {
      if (keep.length) rest.push(keep.pop())
      rest.splice(rest.indexOf(pin), 1)
      keep.push(pin)
    }
    group.list = [...keep, { fold: rest, sub: 0, path: group.path, loose: last.loose, tasks: rest.flatMap(r => r.tasks) }]
    const now = groups.reduce((n, g) => n + g.list.length, 0)
    if (now === count) break
    count = now
  }
  return groups.flatMap(g => g.list)
}

/** What a choice lights: the place, what is under it, and the stops on the way to it. */
export function litBy(work, id) {
  if (!id || !work.has(id)) return null
  const station = work.isStation(id), rows = new Set(work.rowsUnder(id).map(row => row.id)), stops = new Set([id])
  for (const row of work.rowsUnder(id)) {
    for (const { path } of station ? row.routes : work.byId.get(id).routes) {
      if (station && !path.includes(id)) continue
      path.forEach(x => stops.add(x))
    }
  }
  return {
    id, station, rows, stops,
    row: r => (r.fold ? station && r.path.includes(id) : rows.has(r.row.id)),
    way: (r, path) => (r.fold ? station && path.includes(id) : rows.has(r.row.id) && (!station || path.includes(id))),
  }
}
