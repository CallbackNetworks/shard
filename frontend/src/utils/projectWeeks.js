// How often each project was updated, week by week: the pure half of the share page's
// rows (ADR-0197). A week is seven days ending today, as the pile above them counts it.
// Days are the server's, so they are UTC here too.

export const WEEKS = 26
const DAY = 86400000
const dayOf = moment => Math.floor(moment / DAY)

/**
 * `[{ id, name, days: [{ date, count }] }]` as rows, the one updated last first. `weeks` is
 * oldest first and `ago` the days since its last update; a project with none is left out.
 * `layers` is the same weeks built up a day at a time: `layers[0]` holds what each week's
 * first day brought, `layers[1]` its first two together, and the last one is `weeks`.
 * `active` is how many days of each week had any.
 */
export function projectWeeks(projects, now = Date.now()) {
  const today = dayOf(now)
  const rows = projects.map(({ id, name, days = [] }) => {
    const each = Array.from({ length: 7 }, () => new Array(WEEKS).fill(0))
    let ago = Infinity
    for (const d of days) {
      const age = Math.max(0, today - dayOf(Date.parse(`${d.date}T00:00:00Z`)))
      const week = WEEKS - 1 - Math.floor(age / 7)
      if (week < 0 || !d.count) continue
      each[6 - age % 7][week] += d.count
      ago = Math.min(ago, age)
    }
    const layers = each.reduce((all, day) => [...all, day.map((n, w) => n + (all.at(-1)?.[w] || 0))], [])
    const weeks = layers[6], active = weeks.map((_, w) => each.filter(day => day[w]).length)
    return { id, name, weeks, layers, active, ago, total: weeks.reduce((a, b) => a + b, 0) }
  }).filter(r => r.total)
  rows.sort((a, b) => a.ago - b.ago || b.total - a.total || a.name.localeCompare(b.name))
  return { rows, most: Math.max(1, ...rows.flatMap(r => r.weeks)) }
}

/** The first and the last day of a week. */
export function weekSpan(week, now = Date.now()) {
  const last = dayOf(now) - (WEEKS - 1 - week) * 7
  return [new Date((last - 6) * DAY), new Date(last * DAY)]
}

/** "today", "yesterday", "3 days ago", "3 weeks ago", in the reader's language. */
export function agoSaid(days, lang) {
  const said = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (days < 14) return said.format(-days, 'day')
  if (days < 60) return said.format(-Math.floor(days / 7), 'week')
  return said.format(-Math.max(2, Math.floor(days / 30.4)), 'month')
}
