import { useState } from 'react'
import useSlide from '../analytics/useSlide'
import { monthStarts } from '../../utils/workHistory'
import { WEEKS, agoSaid, projectWeeks, weekSpan } from '../../utils/projectWeeks'
import { useShareT } from './shareLang'
import s from './ProjectWeeks.module.css'

const TALL = 28
/** More rows than this wait behind one line. */
const ROWS = 8

/**
 * Which projects are moving and which have gone quiet (ADR-0197): a row each, the one
 * updated last first, a bar for every week it was updated in, and how long ago the last
 * one was. All the rows are on one scale. A week read off shows its count in every row.
 */
export default function ProjectWeeks({ projects, narrow }) {
  const { t, lang } = useShareT()
  const [at, setAt] = useState(null)
  const [all, setAll] = useState(false)
  const now = Date.now()
  const { rows, most } = projectWeeks(projects, now)
  const shown = all || rows.length <= ROWS + 1 ? rows : rows.slice(0, ROWS)
  const span = week => weekSpan(week, now).map(d => d.toLocaleDateString(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' })).join(' – ')
  const updates = count => t('share.chart.updates', { count })
  const slide = useSlide({
    at, steps: WEEKS, onAt: setAt, name: t('share.weeks.chart'),
    words: at == null
      ? shown.map(r => `${r.name}: ${agoSaid(r.ago, lang)}`).join(', ')
      : `${span(at)}: ${shown.filter(r => r.weeks[at]).map(r => `${r.name}, ${updates(r.weeks[at])}`).join('; ') || updates(0)}`,
    find: v => Math.min(WEEKS - 1, Math.max(0, Math.floor(v * WEEKS))),
  })
  const from = now - WEEKS * 7 * 86400000
  const place = time => `${(time - from) / (now - from) * 100}%`
  return (
    <div className={s.weeks}>
      <div className={s.rows}>
        <ul>
          {shown.map(r => (
            <li key={r.id}>
              <b>{r.name}</b>
              <span className={s.bars} aria-hidden="true">
                {r.weeks.map((n, i) => <i key={i} data-off={at != null && at !== i ? '' : undefined} style={n ? { height: Math.max(2, Math.round(n / most * TALL)) } : undefined} />)}
              </span>
              <span className={at != null && r.weeks[at] ? s.read : s.ago}>{at == null ? agoSaid(r.ago, lang) : r.weeks[at] ? updates(r.weeks[at]) : ''}</span>
            </li>
          ))}
        </ul>
        <div className={s.slide} {...slide} />
      </div>
      <div className={s.axis} aria-hidden="true">
        {at == null
          ? monthStarts(from, now, narrow ? 4 : 7).map(time => <span key={time} style={{ left: place(time) }}>{new Date(time).toLocaleDateString(lang, { month: 'short' })}</span>)
          : <span className={s.week} style={at < WEEKS / 2 ? { left: `${at / WEEKS * 100}%` } : { right: `${100 - (at + 1) / WEEKS * 100}%` }}>{span(at)}</span>}
      </div>
      {shown.length < rows.length && <button type="button" className={s.more} onClick={() => setAll(true)}>{t('share.weeks.more', { count: rows.length - shown.length })}</button>}
    </div>
  )
}
