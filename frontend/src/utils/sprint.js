// A sprint on a share page (ADR-0198), from what it took on and when each task was finished.

const DAY = 86400000

/** A day as a whole number: a date as it is written, a moment by the reader's own clock. */
function dayOf(value) {
  if (typeof value === 'string' && value.length === 10) return Date.parse(value) / DAY
  const d = new Date(value)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}

/** What `dayOf` made, as a date to read; the year where a day and a month could be another's. */
export function dateOf(day, lang) {
  const far = Math.abs(day - dayOf(Date.now())) > 182
  const said = new Date(day * DAY).toLocaleDateString(lang, { month: 'short', day: 'numeric', ...(far && { year: 'numeric' }), timeZone: 'UTC' })
  return said.replaceAll(' ', '\u00a0') // never broken over two lines
}

/**
 * `seen` is what was left at the end of each day from the first to today, past the end of a
 * sprint that ran over. `left` is the days to its end: below zero once it is over, null when
 * it has none. `behind` is how many more are unfinished than an even pace would have left.
 */
export function readSprint({ start, end, total, done }, now = Date.now()) {
  const first = dayOf(start), today = dayOf(now), last = end ? Math.max(dayOf(end), first) : null
  const finished = done.map(dayOf)
  const seen = Array.from({ length: Math.max(0, today - first + 1) }, (_, i) => total - finished.filter(d => d <= first + i).length)
  const pace = i => (last == null || last === first ? null : Math.max(0, total * (1 - i / (last - first))))
  const left = last == null ? null : last - today
  return {
    first, last, total, done: done.length, seen, left, pace,
    begun: seen.length > 0,
    span: Math.max(1, (last == null ? today : Math.max(last, today)) - first),
    behind: seen.length && left > 0 && pace(0) != null ? Math.max(0, Math.round(seen.at(-1) - pace(seen.length - 1))) : 0,
    // A line that never moved says nothing its sentence does not.
    moved: seen.length > 2 && seen.some(n => n !== seen[0]),
  }
}

/** The one that ends next first, then the ones that ran over, those without an end, and those to come. */
export function sprintOrder(a, b) {
  const rank = s => (!s ? 4 : !s.begun ? 3 : s.left == null ? 2 : s.left < 0 ? 1 : 0)
  return rank(a) - rank(b) || (a?.left ?? 0) - (b?.left ?? 0)
}
