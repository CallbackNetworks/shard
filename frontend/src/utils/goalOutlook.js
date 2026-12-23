// What the Goals page works out from the server's account of each goal (ADR-0181).
// Pure: no DOM, no clock of its own. The forecast itself is the server's; this only
// orders, groups and places things.

const DAY = 864e5
export const WEEK = 7 * DAY

const RANK = { late: 0, still: 1, slip: 2, close: 3, ready: 4, course: 5, nodate: 6, empty: 7 }
const GROUP = { late: 'needs', still: 'needs', slip: 'needs', close: 'needs', ready: 'needs', course: 'course', nodate: 'rest', empty: 'rest' }
export const GROUPS = ['needs', 'course', 'rest']

const ms = value => (value ? Date.parse(value) : null)

/** One goal as the page reads it: times as numbers, names it does not have to look up. */
export function readGoal(goal) {
  const o = goal.outlook || {}
  return {
    id: goal.id, name: goal.title, status: goal.status,
    total: goal.total_tasks || 0, done: goal.done_tasks || 0, left: o.left ?? 0,
    recent: o.recent ?? 0, weeks: o.weeks ?? 4, state: o.state || 'empty',
    start: ms(o.started) ?? ms(goal.created_at), end: ms(goal.target_date),
    at: ms(o.lands_at), from: ms(o.lands_from), to: ms(o.lands_to),
    rough: !!o.rough, past: !!o.past_date, move: ms(o.move_to), closed: ms(o.closed_at),
    climb: (o.climb || []).map(p => [Date.parse(p.t), p.done]),
    projects: (goal.projects || []).map(p => p.project_id),
  }
}

/** Open goals, the ones that need a look first, then by which date comes first. */
export function openGoals(goals) {
  return goals
    .filter(g => g.status === 'active')
    .sort((a, b) => (RANK[a.state] ?? 9) - (RANK[b.state] ?? 9) || (a.end ?? Infinity) - (b.end ?? Infinity) || a.name.localeCompare(b.name))
}

export function groupGoals(open) {
  return GROUPS.map(key => ({ key, goals: open.filter(g => GROUP[g.state] === key) })).filter(g => g.goals.length)
}

/** The goals the landing view draws, and what its headline counts: only those. */
export function landing(open) {
  const drawn = open.filter(g => g.total > 0 && g.left > 0)
  return {
    drawn,
    miss: drawn.filter(g => g.state === 'late' || g.state === 'slip').length,
    stopped: drawn.filter(g => g.state === 'still').length,
  }
}

/** The open goal whose date comes next. */
export function nextDate(open, now) {
  return open.filter(g => g.end && g.end > now).sort((a, b) => a.end - b.end)[0] || null
}

/**
 * Where a goal's marks go in a chart `height` tall, with `x` mapping time to pixels.
 *
 * Height is how much is done and across is time. The line is solid up to today; from
 * there a guess runs to the top, where the goal is finished, at the pace of the last
 * weeks. A goal standing still runs flat instead, and stops short of its date.
 */
export function climbShape(goal, x, height, now) {
  const top = 4, base = height - 1, y = k => base - (base - top) * k / (goal.total || 1)
  const nx = x(now), ny = y(goal.done)
  const line = goal.climb.map(([t, k]) => [Math.min(x(t), nx), y(k)])
  if (!line.length) line.push([x(goal.start), base])
  line.push([nx, ny])
  let tx = null, ty = ny
  if (goal.left) {
    if (goal.at) { tx = x(goal.at); ty = top } else tx = goal.end && goal.end > now ? x(goal.end) - 9.5 : x(now + 4 * WEEK)
  }
  const at = goal.at ? x(goal.at) : null, due = goal.end ? x(goal.end) : null
  let hi = goal.to ? x(goal.to) : null
  // A range ending on the date's own mark stops short of it, or the two read as one.
  if (hi != null && due != null && Math.abs(hi - due) < 8 && due - 8 > at + 6) hi = due - 8
  return {
    top, base, line, nx, ny, tx, ty, at, due, hi,
    lo: goal.from ? x(goal.from) : null,
    // Landing on its date, near enough: one mark says both.
    one: at != null && due != null && Math.abs(at - due) < 12,
    // The top of the chart reaches as far as anything on it does, a bare guess included.
    ceiling: [x(goal.start), Math.max(x(Math.max(goal.to || 0, goal.end || 0, now)), tx ?? 0)],
  }
}

const wide = text => [...text].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e7f ? 14 : 7.1), 0)

/**
 * The four words on a goal's own chart, placed so none runs into another.
 *
 * The date and the landing belong above the chart and the start and today below it. When
 * the first two would touch, the landing drops below, and today gives way to it.
 */
export function trackLabels(goal, x, width, now, text, measure = wide) {
  const make = (t, s, y, kind, left) => {
    const w = measure(s), l = Math.max(0, Math.min(width - w, left ? x(t) - 6 : x(t) - w / 2))
    return { l, r: l + w, s, y, kind }
  }
  const hit = (p, q) => p && q && p.s && q.s && p.y === q.y && p.l < q.r + 12 && q.l < p.r + 12
  const start = make(goal.start, text.start, 104, 'start', true), today = make(now, text.today, 104, 'today')
  const due = goal.end ? make(goal.end, text.due, 18, 'due') : null
  const land = goal.at ? make(goal.at, text.lands, 18, 'lands') : null
  if (hit(due, land)) {
    const w = land.r - land.l
    land.y = 104
    land.l = Math.max(0, Math.min(width - w, x(goal.at) + 6 - w))
    land.r = land.l + w
    if (hit(land, today)) today.s = ''
  }
  if (hit(start, today) || hit(start, due) || hit(start, land)) start.s = ''
  return [start, today, due, land].filter(q => q && q.s).map(q => ({ x: q.l, y: q.y, text: q.s, kind: q.kind }))
}

/** Month marks for the landing view's axis: a handful, and none crowding today. */
export function monthMarks(from, to, x, most, today) {
  const months = []
  const first = new Date(from)
  for (let d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1)); d.getTime() < to; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    months.push(d.getTime())
  }
  const step = Math.max(1, Math.ceil(months.length / most))
  return months.filter((_, i) => i % step === 0).filter(t => Math.abs(x(t) - today) > 64 && x(t) > 14)
}

/** A length of time the way it is said: days up to a fortnight, weeks after. */
export function spanOf(msDiff) {
  const days = Math.max(1, Math.round(Math.abs(msDiff) / DAY))
  return days < 14 ? { unit: 'days', count: days } : { unit: 'weeks', count: Math.round(days / 7) }
}
