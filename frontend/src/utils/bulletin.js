import { isDueOn } from './overdue'

// The Activity page's own reading of `GET /api/activity/bulletin` (ADR-0179): the server
// says what happened and what needs you; this decides how much of it fits and what to call it.

export const GROUPS = ['needs_you', 'finished', 'open', 'changed']

/** Seeded and imported titles carry their project in brackets or before a colon. */
export function shorten(title = '', max = 30) {
  const bare = title.replace(/^\[[^\]]*\]\s*/, '')
  if (bare.length <= max) return bare
  const cut = bare.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,:;.-]+$/, '')}…`
}

/**
 * The running order: everything that needs you, always; the rest as far as the panel
 * has room, because on a busy night a list of forty is the full log with less in it.
 */
export function orderGroups(stories, room = 12) {
  const crowded = stories.length > room
  return GROUPS.map((key, i) => {
    const all = stories.filter(s => s.group === key)
    const cap = i === 0 || !crowded ? all.length : i === 1 ? 3 : 2
    return { key, total: all.length, shown: all.slice(0, cap), rest: Math.max(0, all.length - cap) }
  }).filter(g => g.total)
}

/** What a mark or a headline is about, when it is one of the two things with a colour. */
export const toneOf = kind => (['failed', 'build_failed', 'unread_build'].includes(kind) ? 'failed' : kind === 'late' ? 'late' : null)

const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** A clock time while it is within the last day or so, and a date once it is not. */
export function clockOf(value, lang, now = new Date()) {
  const at = new Date(value)
  if (now - at < 36 * 3600e3 || same(at, now)) {
    return at.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12: false })
  }
  return at.toLocaleDateString(lang, { month: 'short', day: 'numeric' })
}

/** The share of finished work that agents finished, over some days. */
export function agentShare(days) {
  const you = days.reduce((n, d) => n + d.you, 0), agents = days.reduce((n, d) => n + d.agents, 0)
  return you + agents ? Math.round((agents / (you + agents)) * 100) : null
}

/** Open tasks whose due date is today where the reader is. */
export function dueToday(projects, now = new Date()) {
  return (projects || []).flatMap(p => (p.tasks || []).map(t => ({ ...t, project_id: p.id })))
    .filter(t => isDueOn(t, now))
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
}
