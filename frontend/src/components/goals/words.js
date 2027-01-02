// Every sentence the Goals page says about a goal (ADR-0181). They are fixed sentences
// with numbers put in, never generated: the forecast is arithmetic, and the words have to
// let a reader check it.
import { landing, spanOf } from '../../utils/goalOutlook'

const day = (t, lang) => new Date(t).toLocaleDateString(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const dateOf = day
/** A date inside a sentence that may wrap: it stays on one line. */
export const wholeDate = (t, lang) => day(t, lang).replace(/ /g, '\u00a0').replace(/(?<=\d)(?=\p{Script=Han})|(?<=\p{Script=Han})(?=\d)/gu, '\u2060')
export const longDate = (t, lang) => new Date(t).toLocaleDateString(lang, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function span(msDiff, t) {
  const { unit, count } = spanOf(msDiff)
  return unit === 'days' ? t('goals.span.days', { count }) : t('goals.span.weeks', { count })
}

/** "early Feb": a third of a month, which is all a rough guess can honestly name. */
function part(time, t, lang) {
  const d = new Date(time), n = d.getUTCDate()
  const month = d.toLocaleDateString(lang, { month: 'short', timeZone: 'UTC' })
  if (n < 11) return t('goals.part.early', { month })
  return n < 21 ? t('goals.part.mid', { month }) : t('goals.part.late', { month })
}

export function tagOf(goal, t) {
  switch (goal.state) {
    case 'late': return t('goals.tag.late')
    case 'still': return goal.past ? t('goals.tag.late') : t('goals.tag.still')
    case 'slip': return t('goals.tag.slip')
    case 'close': return t('goals.tag.close')
    case 'ready': return t('goals.tag.ready')
    case 'course': return t('goals.tag.course')
    case 'nodate': return t('goals.tag.nodate')
    case 'reached': return t('goals.tag.reached')
    case 'dropped': return t('goals.tag.dropped')
    default: return t('goals.tag.empty')
  }
}

/** Orange means late and nothing else: only a goal past its date wears it. */
export const isLate = goal => goal.past && goal.status === 'active'

/** When it lands, as exactly as the work behind it allows. */
export function landsOf(goal, t, lang) {
  if (!goal.at) return ''
  if (!goal.rough) return t('goals.lands.around', { date: day(goal.at, lang) })
  const from = part(goal.from, t, lang), to = part(goal.to, t, lang)
  return from === to ? from : t('goals.lands.range', { from, to })
}

/** One measure of lateness beside a goal's name, or its state when it is not late. */
export function shortOf(goal, t, now) {
  if (isLate(goal)) return t('goals.short.late', { span: span(now - goal.end, t) })
  if (goal.state === 'slip') return t('goals.short.slip', { span: span(goal.at - goal.end, t) })
  return goal.state === 'course' ? '' : tagOf(goal, t)
}

/** What the forecast is made of, so the reader can do the sum. */
export function sayOf(goal, t) {
  if (goal.state === 'empty') return t('goals.say.empty')
  if (goal.state === 'ready') return t('goals.say.ready')
  if (goal.state === 'reached' || goal.state === 'dropped') return ''
  if (goal.state === 'still') return t('goals.say.still', { count: goal.left })
  const weeks = Math.round(goal.weeks)
  const window = weeks >= 4 ? t('goals.window.four') : t('goals.window.since', { count: weeks })
  return t(goal.rough ? 'goals.say.rough' : 'goals.say.pace', { recent: goal.recent, window, left: goal.left })
}

/** Everything about a row of the landing view, for whoever cannot point at it. */
export function fullOf(goal, t, lang) {
  const lands = goal.at ? t(goal.end ? 'goals.land.fullDue' : 'goals.land.full', { when: landsOf(goal, t, lang), date: goal.end ? day(goal.end, lang) : '' }) : ''
  return `${lands}${lands ? ' ' : ''}${sayOf(goal, t)}`
}

/** The landing view's headline, as clauses: a line may break between them, never inside one. */
export function landingHead(open, t) {
  const { miss, stopped } = landing(open)
  if (miss && stopped) return [`${t('goals.land.miss', { count: miss })}${t('goals.land.comma')}`, t('goals.land.alsoStopped', { count: stopped })]
  if (miss) return [t('goals.land.miss', { count: miss })]
  if (stopped) return [t('goals.land.stopped', { count: stopped })]
  return [t('goals.land.fine')]
}

/** How a closed goal ended against its date. */
export function whenOf(goal, t, lang) {
  if (!goal.closed) return ''
  const date = day(goal.closed, lang)
  if (goal.state !== 'reached' || !goal.end) return date
  const diff = Math.round((goal.closed - goal.end) / 864e5)
  if (diff === 0) return t('goals.when.onDay', { date })
  return t(diff < 0 ? 'goals.when.early' : 'goals.when.late', { date, span: span(diff * 864e5, t) })
}

/** The season a new goal would naturally aim at: the one after this. */
export function nextSeason(now, t) {
  const m = new Date(now).getMonth()
  return t(['goals.season.spring', 'goals.season.summer', 'goals.season.autumn', 'goals.season.winter'][Math.floor(((m + 1) % 12) / 3)])
}

/**
 * What can be done about a goal from its story, the fitting one first.
 * `left` opens its work, `move` takes the offered date, the rest open the sheet or close it.
 */
export function actionsOf(goal) {
  switch (goal.state) {
    case 'empty': return ['attach', 'edit']
    case 'ready': return ['reached', 'attach', 'edit']
    case 'still': return ['left', 'drop', 'edit']
    case 'nodate': return ['setDate', 'left', 'edit']
    case 'late':
    case 'slip': return ['left', 'move', 'drop', 'edit']
    case 'close': return ['left', 'move', 'edit']
    default: return ['left', 'edit']
  }
}
