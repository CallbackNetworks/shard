export { formatMinutes } from '../../utils/formatTime'

/**
 * Format a date string as short date ("Jun 5", "6月5日") in the share page's language.
 */
export function formatDate(dateStr, lang = 'en') {
  if (!dateStr) return null
  return new Date(dateStr).toLocaleDateString(lang, { month: 'short', day: 'numeric' })
}

// English, for a caller that has no share translator (and for the tests that call
// these directly).
const EN = {
  'share.time.justNow': () => 'just now',
  'share.time.ago': ({ n, unit }) => `${n}${unit} ago`,
  'share.time.in': ({ n, unit }) => `in ${n}${unit}`,
}
const enT = (key, opts) => EN[key](opts)
const UNITS = { d: 'share.time.unitDay', h: 'share.time.unitHour', m: 'share.time.unitMinute' }

/**
 * Format a date string as relative time ("2h ago", "in 3d", "2 小時前").
 * `t` is the share page's translator (`useShareT().t`); without one it is English.
 * Returns null if dateStr is falsy.
 */
export function relativeTime(dateStr, t = null) {
  if (!dateStr) return null
  const d = new Date(dateStr)
  const now = new Date()
  const diff = d - now
  const absDiff = Math.abs(diff)
  const mins = Math.floor(absDiff / 60000)
  const hours = Math.floor(mins / 60)
  const days = Math.floor(hours / 24)
  const tr = t || enT
  const say = (n, u) => tr(diff > 0 ? 'share.time.in' : 'share.time.ago', { n, unit: t ? t(UNITS[u]) : u })
  if (days > 0) return say(days, 'd')
  if (hours > 0) return say(hours, 'h')
  if (mins > 0) return say(mins, 'm')
  return tr('share.time.justNow')
}

// Which door a change came through ("via API", "by workflow rule") is the owner's
// plumbing; a visitor reads what changed.
const SOURCE = /\s+(via (API|bulk update|webhook|assistant|graph API|import|issue sync)|by (pull request|recurrence|workflow rule|cycle duplication))$/
// ... and neither is the key or agent it was signed with ("by api:<key>").
const MACHINE = /\s+by (api|visitor|rule|agent|webhook|mcp):[^"]*$/
export function plainDetail(detail) {
  return detail ? detail.replace(MACHINE, '').replace(SOURCE, '') : detail
}

// Who did it, when that is a person's name. Machine actors ("api:<key>:<agent>",
// "visitor:…", "rule:…") name keys and agents the visitor has no reason to see.
export function personOf(actor) {
  return actor && !actor.includes(':') ? actor : null
}
