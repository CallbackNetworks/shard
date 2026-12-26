import { NEXT_UP_REASONS, foldTasks, tally, workOf } from './workUnits'

// How the Overview's two lists are put together (ADR-0183). Pure: no DOM, no clock.

/** How many projects are drawn before asking for the rest. */
export const PAGE = 50

export const sum = days => (days || []).reduce((a, b) => a + b, 0)

/** Titles seeded or imported often repeat the project they are in ("Payments: fix the
 *  queue"), tag and all; beside the project's own name that reads twice. A tag that is the
 *  title's own ("[WIP] …") stays. */
export function shortTitle(task) {
  const tag = /^\[[^\]]*\]\s*/.exec(task.projectName || '')?.[0] || ''
  const bare = (task.projectName || '').slice(tag.length)
  const title = tag && task.title.startsWith(tag) ? task.title.slice(tag.length) : task.title
  if (!bare || !title.toLowerCase().startsWith(`${bare.toLowerCase()}: `)) return title
  const rest = title.slice(bare.length + 2)
  return rest ? rest[0].toUpperCase() + rest.slice(1) : title
}

/**
 * Projects with work, in the order asked for, and those without any.
 *
 * Size and progress are the server's (ADR-0068); late and failed are counted the way the
 * project's own page counts them. Sorting by done puts the least finished first: that is
 * the end of the list somebody sorting by it is looking for.
 */
export function projectRows(projects, { sort = 'late', now, finished } = {}) {
  const rows = projects.map(p => ({
    id: p.id, name: p.name, total: p.total_tasks || 0, done: p.done_tasks || 0,
    ...tally(foldTasks(workOf(p), now)), days: finished?.[p.id] || null,
  }))
  const by = p => (sort === 'done' ? -p.done / p.total : p[sort])
  const name = (a, b) => a.name.localeCompare(b.name)
  return {
    work: rows.filter(p => p.total).sort((a, b) => by(b) - by(a) || b.late - a.late || b.failed - a.failed || name(a, b)),
    none: rows.filter(p => !p.total).sort(name),
  }
}

const NEVER = Number.MAX_SAFE_INTEGER
const at = iso => (iso ? Date.parse(iso) : NEVER)
const rank = u => (u.reason ? NEXT_UP_REASONS.indexOf(u.reason) : u.status === 'done' ? NEXT_UP_REASONS.length + 1 : NEXT_UP_REASONS.length)
// Within a group: most pressing first, and of the late ones the longest waiting.
const worst = (a, b) => rank(a) - rank(b) || at(a.reasonDate ?? a.due_date) - at(b.reasonDate ?? b.due_date) || a.title.localeCompare(b.title)

/**
 * Units under headings, the biggest group first. By date there is one list with no
 * heading, the oldest date first: the answer to "what has waited longest".
 */
export function taskGroups(units, { by, ownerOf }) {
  if (!units.length) return []
  if (by === 'date') {
    return [{ key: 'date', name: '', units: [...units].sort((a, b) => at(a.due_date) - at(b.due_date) || a.title.localeCompare(b.title)) }]
  }
  const groups = new Map()
  for (const u of units) {
    const name = by === 'owner' ? ownerOf(u) : u.projectName, key = by === 'owner' ? name : u.projectId
    if (!groups.has(key)) groups.set(key, { key, name, units: [] })
    groups.get(key).units.push(u)
  }
  const late = g => g.units.filter(u => u.reason === 'overdue').length
  return [...groups.values()]
    .map(g => ({ ...g, units: g.units.sort(worst) }))
    .sort((a, b) => b.units.length - a.units.length || late(b) - late(a) || a.name.localeCompare(b.name))
}

/** How the work under a task stands, when that is not already what its row says. */
export function subtaskNote(unit, t) {
  const { total, open, late, failed } = unit.subtasks
  if (!total) return null
  if (failed) return t('overview.subs.failed', { count: failed, total })
  if (late) return t('overview.subs.late', { count: late, total })
  if (open) return unit.open ? t('overview.subs.open', { count: open, total }) : t('overview.subs.still', { count: open })
  return t('overview.subs.done', { count: total })
}
