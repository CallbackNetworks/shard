// What a share page says changed lately (ADR-0198): the server says what happened to which
// task and when (`backend/app/services/share_changes.py`); this folds it into days.

/** What came of the work first, then what began, then what was said about it. */
export const KINDS = ['done', 'failed', 'in_progress', 'todo', 'created', 'commented']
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
 * `{ events, cut }` as `[{ day, part, groups: [{ kind, items }] }]`, the newest day first.
 * `day` is where the reader is, not where the server is. A list that was cut short ends in
 * the middle of a day, which is left out where the days after it make a screen of news.
 * Where they do not it stays and is `part`, so that nothing counts what was not sent.
 */
export function changeDays(changes) {
  const days = new Map()
  for (const e of changes?.events || []) {
    const day = dayOf(e.at)
    if (!days.has(day)) days.set(day, new Map())
    const tasks = days.get(day)
    tasks.set(e.id, [...(tasks.get(e.id) || []), e])
  }
  const all = [...days].sort(([a], [b]) => b - a).map(([day, tasks], i) => {
    const told = [...tasks.values()].map(outcome)
    const groups = KINDS.map(kind => ({ kind, items: told.filter(e => e.kind === kind) })).filter(g => g.items.length)
    return { day, part: !!changes.cut && i === days.size - 1, groups }
  })
  if (changes?.cut && all.slice(0, -1).reduce((sum, d) => sum + rowsOf(d), 0) >= SCREEN) all.pop()
  return all
}

/** At most this many of one kind in a day before the rest are a number. */
export const EACH = 5
/** One more is shown rather than counted: "1 more" takes the room it would have saved. */
export const cutTo = (items, most = EACH) => (items.length > most + 1 ? items.slice(0, most) : items)

/** About as many tasks as a screen holds. */
const SCREEN = 10
const rowsOf = day => day.groups.reduce((sum, g) => sum + cutTo(g.items).length, 0)

/** How many days, none of them split, make so many screens of news. */
export function daysFor(days, screens) {
  let n = 0
  for (let i = 0; i < screens; i++) {
    for (let seen = 0; n < days.length && seen < SCREEN; n++) seen += rowsOf(days[n])
  }
  return n
}
