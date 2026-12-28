// What a share page says changed lately (ADR-0198): the server says what happened to which
// task and when (`backend/app/services/share_changes.py`); this folds it into days.

/** What came of the work first, then what began, then what was said about it. */
export const KINDS = ['done', 'failed', 'in_progress', 'todo', 'created', 'decided', 'commented']
const STATUS = new Set(['done', 'failed', 'in_progress', 'todo'])

const dayOf = at => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }

/** A task is in a day once, under where that day left it; new work that has not moved is new. */
function outcome(events) {
  const status = events.find(e => STATUS.has(e.kind))
  const born = events.find(e => e.kind === 'created')
  if (status && !(born && status.kind === 'todo')) return status
  return born || events[0]
}

/**
 * `{ events, cut }` as `[{ day, groups: [{ kind, items }], size }]`, the newest day first.
 * `day` is where the reader is, not where the server is. A list that was cut short ends in
 * the middle of a day, and that day would be told wrong, so it is left out.
 */
export function changeDays(changes) {
  const days = new Map()
  for (const e of changes?.events || []) {
    const day = dayOf(e.at)
    if (!days.has(day)) days.set(day, new Map())
    const tasks = days.get(day)
    tasks.set(e.id, [...(tasks.get(e.id) || []), e])
  }
  const all = [...days].sort(([a], [b]) => b - a)
  if (changes?.cut && all.length > 1) all.pop()
  return all.map(([day, tasks]) => {
    const told = [...tasks.values()].map(outcome)
    const groups = KINDS.map(kind => ({ kind, items: told.filter(e => e.kind === kind) })).filter(g => g.items.length)
    return { day, groups, size: told.length }
  })
}

/** At most this many of one kind in a day before the rest are a number. */
export const EACH = 5
/** One more is shown rather than counted: "1 more" takes the room it would have saved. */
export const cutTo = (items, most = EACH) => (items.length > most + 1 ? items.slice(0, most) : items)

/** How many days it takes to fill the first screen of news. */
export function firstDays(days, rows = 10) {
  let n = 0, seen = 0
  while (n < days.length && seen < rows) seen += days[n++].groups.reduce((sum, g) => sum + cutTo(g.items).length, 0)
  return n
}
