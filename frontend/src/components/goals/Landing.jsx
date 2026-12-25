import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WEEK, landing, monthMarks } from '../../utils/goalOutlook'
import GoalClimb from './GoalClimb'
import { fullOf, landingHead } from './words'
import Third from '../bulletin/Third'
import b from '../bulletin/Bulletin.module.css'
import s from './Goals.module.css'

const Sample = ({ children }) => <svg width="44" height="20" aria-hidden="true">{children}</svg>

/** The same strokes the chart uses, each beside what it means. */
function Legend() {
  const { t } = useTranslation()
  return (
    <section className={b.order} aria-label={t('goals.read.title')}>
      <header><span>{t('goals.read.title')}</span></header>
      <ul className={s.read}>
        <li>
          <Sample><path d="M2 18L16 13 30 10 42 4V18Z" fill="url(#goal-fade)" /><path d="M2 18L16 13 30 10 42 4" fill="none" stroke="var(--ink)" strokeWidth="1.25" /></Sample>
          <span>{t('goals.read.done')}</span>
        </li>
        <li>
          <Sample><path d="M2 17L42 5V18H2Z" fill="var(--sc-top, #fff)" fillOpacity=".1" mask="url(#goal-right)" /><path d="M2 17L42 5" stroke="var(--soft)" strokeDasharray="3 3" /></Sample>
          <span>{t('goals.read.pace')}</span>
        </li>
        <li>
          <Sample><path d="M6 10H38M6 7v6M38 7v6" stroke="var(--ink)" strokeOpacity=".7" shapeRendering="crispEdges" /><rect x="18.5" y="6.5" width="7" height="7" fill="var(--ink)" /></Sample>
          <span>{t('goals.read.lands')}</span>
        </li>
        <li>
          <Sample><rect x="18.5" y="6.5" width="7" height="7" fill="none" stroke="var(--ink)" shapeRendering="crispEdges" /></Sample>
          <span>{t('goals.read.date')}</span>
        </li>
      </ul>
    </section>
  )
}

/**
 * Every open goal on one line of time (ADR-0181): which will be done by its date.
 *
 * Only goals with something left to do are drawn, and the headline counts only those.
 * Pointing at one, or reaching it with the keyboard, says the numbers behind it.
 */
export default function Landing({ open, now, narrow, room, onOpen }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { drawn } = landing(open)
  const box = useRef(null)
  const [width, setWidth] = useState(900)
  const [hot, setHot] = useState(null)
  useLayoutEffect(() => {
    const measure = () => setWidth(Math.max(240, (box.current?.clientWidth || 900) - (narrow ? 0 : 324)))
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [narrow])

  const from = Math.min(now, ...drawn.map(g => g.start))
  const to = Math.max(now + 10 * WEEK, ...drawn.map(g => Math.max(g.end || 0, g.to || 0))) + 5 * 864e5
  const x = time => (time - from) / (to - from) * (width - 12) + 6
  const today = x(now), row = Math.max(32, Math.min(66, Math.floor(room / Math.max(1, drawn.length))))
  const plot = narrow ? 40 : row - 14
  const pointed = drawn.find(g => g.id === hot)
  return (
    <>
      {drawn.length > 0 && (
        <div className={b.board} ref={box}>
          <div className={s.axis}>
            {monthMarks(from, to, x, narrow ? 4 : 7, today).map(time => (
              <span key={time} style={{ left: x(time) }}>{new Date(time).toLocaleDateString(lang, { month: 'short', timeZone: 'UTC' })}</span>
            ))}
            <span className={s.now} style={{ left: today }}>{t('goals.today')}</span>
          </div>
          <div
            className={`${s.rows} ${pointed ? s.pointing : ''}`} style={{ '--row': `${row}px` }}
            onPointerLeave={() => setHot(null)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setHot(null) }}
          >
            {drawn.map(g => (
              <button
                key={g.id} type="button" className={`${s.row} ${g.id === hot ? s.hi : ''}`}
                aria-label={`${g.name}. ${t('goals.progressOf', { done: g.done, total: g.total })}. ${fullOf(g, t, lang)}`}
                onPointerEnter={() => setHot(g.id)} onFocus={() => setHot(g.id)} onClick={() => onOpen(g.id)}
              >
                <span><b>{g.name}</b><small>{t('goals.ofTotal', { done: g.done, total: g.total })}</small></span>
                <svg height={plot}><GoalClimb goal={g} x={x} height={plot} now={now} /></svg>
              </button>
            ))}
            {!narrow && <div className={s.today} style={{ left: 324 + Math.round(today) }} />}
          </div>
        </div>
      )}
      <div className={b.desk}>
        <Third
          id="landing" short tag={t('goals.land.tag')} line={pointed ? fullOf(pointed, t, lang) : t('goals.land.hint')}
          // One child, because the headline is a flex box: clauses as its own children would
          // sit side by side and never wrap. The gap between clauses is a text of its own: a
          // line can break there, and cannot at a space that ends an unbreakable clause.
          title={<span>{landingHead(open, t).flatMap((clause, i) => [i ? t('goals.land.gap') : null, <span key={clause} className={s.clause}>{clause}</span>])}</span>}
        />
        {drawn.length > 0 && <Legend />}
      </div>
    </>
  )
}
