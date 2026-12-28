// A sprint on a share page (ADR-0198), from the days the server counted.

const DAY = 86400000
const iso = time => new Date(time).toISOString().slice(0, 10)

/**
 * `seen` is the days up to today: the server counts to the sprint's last day, and what is
 * left on a day that has not come is nothing anyone knows. `left` is the days to its end,
 * below zero once it is over and null when it has none.
 */
export function readSprint({ days, end }, now = Date.now()) {
  const today = iso(now), seen = days.filter(d => d.date <= today)
  const last = seen.at(-1) || days[0], total = last.remaining + last.done
  return {
    total, done: last.done, seen, span: days.length - 1,
    start: days[0].date, end: end ? end.slice(0, 10) : null,
    left: end ? Math.round((Date.parse(end.slice(0, 10)) - Date.parse(today)) / DAY) : null,
    begun: seen.length > 0,
    // A line that never moved says nothing its sentence does not.
    moved: seen.length > 2 && seen.some(d => d.remaining !== seen[0].remaining),
  }
}
