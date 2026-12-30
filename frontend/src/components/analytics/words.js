// Every sentence the Analytics page says (ADR-0184). Fixed sentences with the server's
// numbers put in: the headline of the first angle is the subtraction itself, so it can
// never disagree with the rows beside it.
import { ageOf, hoursOf } from '../../utils/workHistory'

// Chinese may break between any two characters: these are read as one.
const JOINED = /(個月|小時)(以[上內])?|個專案|未完成|還有|做完|結束|大約|放得比這更久/g
/**
 * A sentence that breaks between its numbers and never inside one: "5 months", "15% longer"
 * "37h 45m", "Dec 3" and "1 in 46" each stay on a line.
 */
export const kept = said => said
  .replace(/(\p{Script=Han}|\b\p{Lu}\p{Ll}{2}|\d in|\dh) (?=\d)/gu, '$1\u00a0')
  .replace(/(\d[hm%]?) (?=\p{L})/gu, '$1\u00a0')
  .replace(/(\p{Script=Han})(?=的)/gu, '$1\u2060')
  .replace(JOINED, unit => [...unit].join('\u2060'))
/**
 * Chinese has no spaces to break at, so a line ends where a clause does. Each clause of a
 * sentence, and whether it is short enough to stay whole on the narrowest phone.
 */
export const clausesOf = said => kept(said).split(/(?<=[，。：])/).map(text => {
  const han = text.match(/[\p{Script=Han}，。：]/gu)?.length || 0
  const other = text.replaceAll('\u2060', '').length - han
  return { text, whole: han > 0 && han + other * 0.55 <= 13 }
})
/** The same sentence as plain text that breaks at the same places. */
export const plainly = said => clausesOf(said).map(({ text, whole }) => (whole ? text.replace(/(\p{Script=Han})(?=\p{Script=Han})/gu, '$1\u2060') : text)).join('')

const said = ({ unit, count }, t) => t(`analytics.span.${unit}`, { count })
export const span = (days, t) => said(ageOf(days), t)
/** How long something has been open so far. */
export const soFar = (days, t) => said(ageOf(days, Math.floor), t)
export function duration(minutes, t) {
  const { h, m } = hoursOf(minutes)
  if (!h) return t('analytics.duration.m', { m })
  return m ? t('analytics.duration.hm', { h, m }) : t('analytics.duration.h', { h })
}
export const dayOf = (iso, lang) => new Date(iso).toLocaleDateString(lang, { month: 'short', day: 'numeric' })
export const percentOf = share => Math.round(share * 100)

const EMPTY = t => ({ tag: t('analytics.empty.tag'), title: t('analytics.empty.title'), line: t('analytics.empty.line') })

/** What the pointed week says, for the line under the headline and for the slider. */
export function weekSaid(week, t, lang) {
  return t(week.failed ? 'analytics.pile.weekFailed' : 'analytics.pile.week', {
    date: dayOf(week.to, lang), came: week.came_in, finished: week.finished, failed: week.failed, open: week.open,
  })
}

export function pileWords(pile, { t, lang }) {
  if (pile.state === 'empty') return EMPTY(t)
  const { came_in: came, finished, failed } = pile.recent, since = pile.recent_from
  const title = () => {
    if (!pile.finished && !pile.failed) return t('analytics.pile.unfinished', { count: pile.tasks })
    if (pile.state === 'few') return t(pile.failed ? 'analytics.pile.fewFailed' : 'analytics.pile.few', { count: pile.tasks, finished: pile.finished, failed: pile.failed })
    // A failed task is gone from the pile without being finished: with any about, the word
    // is "closed", or the headline would not add up with the count beside it.
    const kind = failed ? 'closed' : 'finished'
    if (pile.net > 0) return t(`analytics.pile.more.${kind}`, { count: pile.net })
    if (pile.net < 0) return t(`analytics.pile.less.${kind}`, { count: -pile.net })
    return came ? t(`analytics.pile.same.${kind}`) : t('analytics.pile.none')
  }
  const line = failed
    ? t('analytics.pile.sinceFailed', { date: dayOf(since, lang), came, finished, failed })
    : pile.first
      ? t('analytics.pile.first', { date: dayOf(pile.first, lang) })
      : t('analytics.pile.since', { date: dayOf(since, lang), came: came ? t('analytics.pile.someCame', { n: came }) : t('analytics.pile.noneCame'), count: finished })
  // A pile that is gone because all of it failed is not good news.
  const tag = pile.failed && !pile.finished && !pile.open ? 'failed' : pile.state
  return { tag: t(`analytics.pile.tag.${tag}`), title: title(), line }
}

export function ageSaid(point, t) {
  return `${t('analytics.time.by', { span: span(point.age, t), percent: percentOf(point.share) })}${t('analytics.gap')}${t('analytics.time.older', { count: point.open_past })}`
}

export function timeWords(time, { t }) {
  if (time.state === 'empty') return EMPTY(t)
  const tag = t(`analytics.time.tag.${time.state}`)
  if (time.state === 'unfinished') {
    return {
      tag, title: t('analytics.time.cannot'),
      line: time.open ? `${t('analytics.time.waiting', { count: time.open, span: soFar(time.oldest_open, t) })}${t('analytics.gap')}${t('analytics.time.starts')}` : t('analytics.time.allFailed', { count: time.tasks }),
    }
  }
  if (time.state === 'few') return { tag, title: t('analytics.time.few', { count: time.tasks }), line: t('analytics.time.fromFive') }

  const title = time.state === 'stale'
    ? t('analytics.time.rarely')
    : time.half != null ? t('analytics.time.half', { span: span(time.half, t) }) : t('analytics.time.underHalf', { span: span(time.far, t) })
  const after = span(time.far - 30, t)
  const line = !time.past_month
    ? t('analytics.time.nonePast')
    // Fewer than five ever got that old: how many are open is all that can be said.
    : time.later == null ? t('analytics.time.past', { count: time.past_month })
      : time.later <= 0 ? t('analytics.time.never')
        : time.later <= 0.5 ? t('analytics.time.oneIn', { n: Math.max(2, Math.round(1 / time.later)), span: after })
          : t('analytics.time.share', { percent: percentOf(time.later), span: after })
  return { tag, title, line }
}

const wayOf = percent => (Math.abs(percent) <= 10 ? 'right' : percent > 0 ? 'over' : 'under')

export function guessWords(guess, { t, name }) {
  const tag = t(`analytics.guess.tag.${guess.state}`)
  if (guess.state === 'empty') return { tag, title: t('analytics.guess.none'), line: t('analytics.guess.how') }
  if (guess.state === 'few') return { tag, title: t('analytics.guess.few', { count: guess.tasks }), line: t('analytics.guess.fromThree') }
  const { worst, other } = guess
  const size = { long: worst.least, short: worst.most }[worst.group]
  const title = t(`analytics.guess.${worst.group}.${guess.state}`, { percent: Math.abs(worst.percent), size: size && duration(size, t) })
  const parts = []
  if (guess.fallback) parts.push(t('analytics.guess.fallback', { name, count: guess.own }))
  if (other) {
    parts.push(t('analytics.guess.goesBy', { count: worst.tasks }))
    parts.push(t(`analytics.guess.rest.${other.group}.${wayOf(other.percent)}`, { count: other.tasks, percent: Math.abs(other.percent) }))
  }
  parts.push(t('analytics.guess.sum', { said: duration(guess.said, t), took: duration(guess.took, t) }))
  return { tag, title, line: parts.join(t('analytics.gap')) }
}
