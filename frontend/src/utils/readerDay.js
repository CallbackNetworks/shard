export const DAY = 86400000

/** A day as a whole number: a date as it is written, a moment by the reader's own clock. */
export function readerDay(value) {
  if (typeof value === 'string' && value.length === 10) return Date.parse(value) / DAY
  const d = new Date(value)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}

/** What `readerDay` made, as the server writes it: "2026-12-14". */
export const writtenDay = day => new Date(day * DAY).toISOString().slice(0, 10)

/** What `readerDay` made, as a date to read; the year where a day and a month could be another's. */
export function dateOf(day, lang) {
  const far = Math.abs(day - readerDay(Date.now())) > 182
  const said = new Date(day * DAY).toLocaleDateString(lang, { month: 'short', day: 'numeric', ...(far && { year: 'numeric' }), timeZone: 'UTC' })
  return said.replaceAll(' ', '\u00a0') // never broken over two lines
}

/** The name of where the reader is ("Asia/Taipei"), for a server that counts in days. */
export const readerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
