import { useEffect, useRef, useState } from 'react'
import useSlide from '../analytics/useSlide'
import useWidth from '../../hooks/useWidth'
import { monthStarts, roomFor } from '../../utils/workHistory'
import { DAY } from '../../utils/readerDay'
import { WEEKS, agoSaid, projectWeeks, weekSpan } from '../../utils/projectWeeks'
import { useShareT } from './shareLang'
import WeekLayers from './WeekLayers'
import s from './ProjectWeeks.module.css'

/** More rows than this wait behind one line. */
const ROWS = 8

/**
 * Which projects are moving and which have gone quiet (ADR-0197): a row each, the one
 * updated last first, how often it was updated week by week, and how long ago the last one
 * was. All the rows are on one scale, and they cover the `count` weeks the pile above does,
 * each under its own. A week read off says in every row how many updates it had and over how many days.
 */
export default function ProjectWeeks({ projects, count = WEEKS, narrow }) {
  const { t, lang } = useShareT()
  const [at, setAt] = useState(null)
  const [all, setAll] = useState(false)
  const [axis, width] = useWidth()
  // Closing a long list pulls the button up, perhaps past the top of the screen.
  const more = useRef(null), was = useRef(all)
  useEffect(() => {
    if (was.current && !all) more.current?.scrollIntoView?.({ block: 'nearest' })
    was.current = all
  }, [all])
  const now = Date.now()
  const { rows, most } = projectWeeks(projects, now, count)
  const long = rows.length > ROWS + 1, shown = long && !all ? rows.slice(0, ROWS) : rows
  const span = week => weekSpan(week, now, count).map(d => d.toLocaleDateString(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' })).join(' – ')
  const updates = n => t('share.chart.updates', { count: n })
  const said = (row, week) => (row.weeks[week] > 1 ? t('share.weeks.read', { count: row.active[week], n: row.weeks[week] }) : updates(row.weeks[week]))
  const slide = useSlide({
    at, steps: count, onAt: setAt, name: t('share.weeks.chart'),
    words: at == null
      ? shown.map(r => `${r.name}: ${agoSaid(r.ago, lang)}`).join(', ')
      : `${span(at)}: ${shown.filter(r => r.weeks[at]).map(r => `${r.name}, ${said(r, at)}`).join('; ') || updates(0)}`,
    find: v => Math.min(count - 1, Math.max(0, Math.floor(v * count))),
  })
  // The end of today, as in the pile above: a month begins at the same place in both.
  const end = new Date(now).setHours(24, 0, 0, 0), from = end - count * 7 * DAY
  const place = time => (time - from) / (end - from) * width
  return (
    <div className={s.weeks} style={{ '--of': roomFor(count, narrow) }}>
      <div ref={axis} className={s.axis} data-reading={at != null || undefined} aria-hidden="true">
        {at == null
          ? monthStarts(from, end, narrow ? 3 : 7).filter(time => place(time) < width - 30).map(time => <span key={time} style={{ left: place(time) }}>{new Date(time).toLocaleDateString(lang, { month: 'short' })}</span>)
          : <span className={s.week} style={at < count / 2 ? { left: `${at / count * 100}%` } : { right: `${100 - (at + 1) / count * 100}%` }}>{span(at)}</span>}
      </div>
      <div className={s.rows}>
        <ul>
          {shown.map(r => (
            <li key={r.id}>
              <b>{r.name}</b>
              <WeekLayers row={r} most={most} width={width} at={at} />
              <span className={at != null ? s.read : s.ago} data-rest={agoSaid(r.ago, lang)} data-read={r.weeks.map((_, week) => said(r, week)).reduce((a, b) => (b.length > a.length ? b : a))}><span>{at == null ? agoSaid(r.ago, lang) : r.weeks[at] ? said(r, at) : ''}</span></span>
            </li>
          ))}
        </ul>
        <div className={s.slide} {...slide} />
      </div>
      {/* It stays when the rest is out, so the keyboard keeps its place. */}
      {long && <button ref={more} type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('share.weeks.less') : t('share.weeks.more', { count: rows.length - ROWS })}</button>}
    </div>
  )
}
