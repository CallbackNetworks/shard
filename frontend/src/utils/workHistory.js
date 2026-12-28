// The Analytics page's pure half (ADR-0184): the server works out what is true
// (`backend/app/services/work_history.py`) and this turns it into shapes, rows and files.

export const MONTH = 30
/** At most this many project rows; the rest are one line under them. */
export const ROWS = 6
/** On a low screen the picture needs the height more than the table does. */
export const ROWS_LOW = 4

/**
 * An age in days the way it is said: days up to a fortnight, weeks to two months. What is
 * still going on is said in full days, as a birthday is: eight and a half is not yet nine.
 */
export function ageOf(days, whole = Math.round) {
  const n = Math.max(1, whole(days))
  if (n < 14) return { unit: 'days', count: n }
  if (n < 60) return { unit: 'weeks', count: whole(n / 7) }
  return { unit: 'months', count: Math.max(2, whole(n / 30.4)) }
}

const DAYS = { days: 1, weeks: 7, months: 30.4 }
/**
 * Where the curve can be read: once for each age there is a word for. Two points that are
 * both "1 day" would be two steps of a key that seem to say different things of one day.
 */
export function ageStops(curve) {
  const stops = new Map()
  for (const point of curve.slice(1)) {
    const { unit, count } = ageOf(point.age), off = Math.abs(point.age - count * DAYS[unit]), was = stops.get(unit + count)
    if (!was || off < was.off) stops.set(unit + count, { point, off })
  }
  return [...stops.values()].map(s => s.point)
}

/** Minutes as whole hours and minutes. */
export function hoursOf(minutes) {
  const all = Math.round(minutes)
  return { h: Math.floor(all / 60), m: all % 60 }
}

/** How much of its room a picture of so many weeks takes: a few spread over all of it would be slabs, not a history. */
export const roomFor = (weeks, narrow) => (weeks < 8 && !narrow ? 0.6 : 1)

const left = row => row.recent.finished + row.recent.failed
const ORDER = {
  pile: (a, b) => (b.recent.came_in - left(b)) - (a.recent.came_in - left(a)) || b.open - a.open || a.name.localeCompare(b.name),
  time: (a, b) => b.past_month - a.past_month || a.finished - b.finished || a.name.localeCompare(b.name),
}

/**
 * The projects beside a chart, the one with most to say first. The chosen one is always
 * among them, and whatever does not fit is added up, so the columns still come to the total
 * (a row inside another row aside: that work is in both).
 */
export function projectRows(projects, view, chosen, most = ROWS) {
  const all = [...projects].sort(ORDER[view])
  if (all.length <= most) return { rows: all, rest: null }
  const rows = all.slice(0, most - 1)
  const me = all.find(p => p.id === chosen)
  if (me && !rows.includes(me)) rows[rows.length - 1] = me
  const others = all.filter(p => !rows.includes(p))
  // A project's row counts the projects inside it too. The rest is therefore everything there
  // is, less what the rows above already say, with no task in it twice.
  const outer = list => list.filter(p => !list.some(q => p.inside.includes(q.id)))
  const added = (list, pick) => outer(list).reduce((n, p) => n + pick(p), 0)
  const sum = pick => added(all, pick) - added(rows, pick)
  return {
    rows,
    rest: {
      count: others.length,
      recent: { came_in: sum(p => p.recent.came_in), finished: sum(p => p.recent.finished), failed: sum(p => p.recent.failed) },
      open: sum(p => p.open), finished: sum(p => p.finished), past_month: sum(p => p.past_month),
    },
  }
}

/** Whether there is a line worth drawing: something was open or moved at some point. */
export const hasPile = pile => pile.open_before > 0 || pile.weeks.some(w => w.came_in || w.finished || w.failed || w.open)

/** The first of each month between two moments, at most `most` of them. */
export function monthStarts(from, to, most = 7) {
  const months = [], first = new Date(from)
  for (let d = new Date(first.getFullYear(), first.getMonth() + 1, 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(d.getTime())
  const step = Math.max(1, Math.ceil(months.length / most))
  return months.filter((_, i) => i % step === 0)
}

/**
 * The ages marked under the line. The last one that fits is always kept; one that would
 * run into it, or into the one before, is left out, and a fortnight goes before a week does.
 */
export function ageMarks(far, x, gap) {
  const marks = [1, 7, 14, 30, 60, 90, 180].filter(age => age <= far && (age !== 14 || x(14) - x(7) >= gap))
  const kept = []
  for (const age of marks.reverse()) if (!kept.length || x(kept[0]) - x(age) >= gap) kept.unshift(age)
  return kept
}

/**
 * Where to put a tick for each open task: two pixels apart at least, so a crowd stays
 * countable, and never past the end of the line.
 */
export function spread(ages, x, width) {
  const ticks = []
  for (const age of ages) ticks.push(Math.max(Math.round(x(age)) + 0.5, (ticks.at(-1) ?? -9) + 3))
  for (let i = ticks.length - 1, most = Math.floor(width) - 0.5; i >= 0 && ticks[i] > most; i--, most -= 3) ticks[i] = most
  return ticks
}

/** The scale of the estimates, in percent of its width: an hour to two is as wide as two to four. */
export function minuteScale(rows) {
  const ends = rows.flatMap(r => [r.said, r.took])
  const lo = Math.log(Math.min(27, ...ends) * 0.9), hi = Math.log(Math.max(500, ...ends) * 1.12)
  const at = minutes => (Math.log(minutes) - lo) / (hi - lo) * 100
  const marks = [5, 15, 30, 60, 120, 240, 480, 960, 1920].filter(m => Math.log(m) > lo && Math.log(m) < hi)
  return { at, marks: marks.filter(m => (m >= 30 && m <= 480) || (m < 30 ? at(30) - at(m) > 12 : at(m) - at(480) > 12)) }
}

// A cell that starts like a formula is run as one by a spreadsheet: a title is only text.
const cell = value => {
  const text = value == null ? '' : typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Rows as a file a spreadsheet opens; the mark at the front keeps Chinese readable in Excel. */
export const csvOf = rows => `\ufeff${rows.map(row => row.map(cell).join(',')).join('\r\n')}\r\n`

const localDay = iso => {
  const d = new Date(iso), two = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}
const tenth = n => Math.round(n * 10) / 10

/** What each chart is drawn from, one table each. `name` puts a heading into words. */
export function tableOf(view, report, name) {
  if (view === 'pile') {
    return [
      ['week', 'cameIn', 'finished', 'failed', 'open'].map(name),
      ...report.pile.weeks.map(w => [localDay(w.to), w.came_in, w.finished, w.failed, w.open]),
    ]
  }
  if (view === 'time') {
    return [
      ['age', 'share', 'older'].map(name),
      ...report.time.curve.map(p => [tenth(p.age), tenth(p.share * 100), p.open_past]),
    ]
  }
  return [
    ['task', 'project', 'said', 'took'].map(name),
    ...report.guess.rows.map(r => [r.title, r.project_name, r.said, r.took]),
  ]
}
