// How often each project was updated, week by week: the pure half of the share page's
// rows (ADR-0197). A week is seven days ending today, as the pile above them counts it.
// Days are the reader's, as the server was asked to count them.

import { DAY, readerDay } from './readerDay'

/** Half a year, unless the work is younger than that. */
export const WEEKS = 26

/**
 * `[{ id, name, days: [{ date, count }] }]` as rows, the one updated last first. `weeks` is
 * oldest first, `count` of them, and `ago` the days since its last update; a project with
 * none in those weeks is left out.
 * `daily` is the same weeks a day at a time, and `active` how many days of each had any.
 */
export function projectWeeks(projects, now = Date.now(), count = WEEKS) {
  const today = readerDay(now)
  const rows = projects.map(({ id, name, days = [] }) => {
    const daily = new Array(count * 7).fill(0)
    let ago = Infinity
    for (const d of days) {
      const age = Math.max(0, today - readerDay(d.date))
      if (age >= daily.length || !d.count) continue
      daily[daily.length - 1 - age] += d.count
      ago = Math.min(ago, age)
    }
    const byWeek = Array.from({ length: count }, (_, w) => daily.slice(w * 7, w * 7 + 7))
    const weeks = byWeek.map(days => days.reduce((a, b) => a + b, 0)), active = byWeek.map(days => days.filter(Boolean).length)
    return { id, name, daily, weeks, active, ago, total: weeks.reduce((a, b) => a + b, 0) }
  }).filter(r => r.total)
  rows.sort((a, b) => a.ago - b.ago || b.total - a.total || a.name.localeCompare(b.name))
  return { rows, most: Math.max(1, ...rows.flatMap(r => r.weeks)) }
}

/** The first and the last day of a week, `count` of them ending today. */
export function weekSpan(week, now = Date.now(), count = WEEKS) {
  const last = readerDay(now) - (count - 1 - week) * 7
  return [new Date((last - 6) * DAY), new Date(last * DAY)]
}

/** "today", "yesterday", "3 days ago", "3 weeks ago", in the reader's language. */
export function agoSaid(days, lang) {
  const said = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (days < 14) return said.format(-days, 'day')
  if (days < 60) return said.format(-Math.floor(days / 7), 'week')
  return said.format(-Math.max(2, Math.floor(days / 30.4)), 'month')
}
