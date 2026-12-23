import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { groupGoals, trackLabels } from '../../utils/goalOutlook'
import { useCue } from '../bulletin/Third'
import GoalClimb from './GoalClimb'
import { actionsOf, dateOf, isLate, landsOf, sayOf, shortOf, tagOf } from './words'
import b from '../bulletin/Bulletin.module.css'
import s from './Goals.module.css'

const PLOT = 56

/** A goal's own chart, with the four words that belong on it. */
function Track({ goal, now, onDate }) {
  const { t, i18n } = useTranslation()
  const box = useRef(null)
  const [width, setWidth] = useState(600)
  useLayoutEffect(() => {
    const measure = () => setWidth(Math.max(200, (box.current?.clientWidth || 640) - 40))
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  const lang = i18n.language
  const from = goal.start, to = Math.max(goal.end || 0, goal.to || 0, now + 28 * 864e5)
  const x = time => (time - from) / (to - from) * (width - 14) + 7
  const lands = landsOf(goal, t, lang)
  const labels = trackLabels(goal, x, width, now, {
    start: dateOf(goal.start, lang), today: t('goals.today'),
    due: goal.end ? t('goals.track.due', { date: dateOf(goal.end, lang) }) : '', lands: lands ? t('goals.track.lands', { when: lands }) : '',
  })
  const summary = [t('goals.progressOf', { done: goal.done, total: goal.total }), lands && t('goals.track.lands', { when: lands }), goal.end && t('goals.track.due', { date: dateOf(goal.end, lang) })].filter(Boolean).join(', ')
  return (
    <div className={`${s.track} ${b.wipe}`} style={{ '--d': '.11s' }} ref={box}>
      <svg height="112" role="img" aria-label={summary}>
        {labels.map(l => (l.kind === 'due'
          ? (
            <text
              key={l.kind} x={l.x} y={l.y} className={`${s.dueWord} ${isLate(goal) ? s.lateWord : ''}`} role="button" tabIndex={0}
              aria-label={t('goals.changeDate', { date: dateOf(goal.end, lang) })} onClick={onDate}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDate() } }}
            >{l.text}</text>
          )
          : <text key={l.kind} x={l.x} y={l.y} className={l.kind === 'start' ? undefined : s.inkWord}>{l.text}</text>
        ))}
        <g transform="translate(0,28)">
          <GoalClimb goal={goal} x={x} height={PLOT} now={now} />
          <rect x={Math.round(x(now))} y="0" width="1" height="62" fill="var(--ink)" />
        </g>
      </svg>
    </div>
  )
}

/**
 * The goals one at a time, with all of them beside it (ADR-0181).
 *
 * A story is a goal's state, its name, its chart, the sentence the forecast is made of,
 * and what can be done about it, the fitting thing first. The running order puts what
 * needs a look at the top.
 */
export default function Story({ open, selected, now, href, busy, onSelect, onCut, onAct, onNew }) {
  const { t, i18n } = useTranslation()
  const groups = useMemo(() => groupGoals(open), [open])
  const goal = open.find(g => g.id === selected) || open[0]
  const [shown, leaving] = useCue(goal?.id, goal)
  useEffect(() => { onCut(shown || null) }, [shown, onCut])

  const walk = e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step || !e.target.closest('[data-row]')) return
    e.preventDefault()
    const all = [...e.currentTarget.querySelectorAll('[data-row]')]
    all[Math.max(0, Math.min(all.length - 1, all.indexOf(e.target.closest('[data-row]')) + step))]?.focus()
  }

  if (!shown) return null
  const lang = i18n.language, tag = tagOf(shown, t)
  const label = key => {
    switch (key) {
      case 'left': return t('goals.act.left')
      case 'move': return t('goals.act.move', { date: dateOf(shown.move, lang) })
      case 'drop': return t('goals.act.drop')
      case 'reached': return t('goals.act.reached')
      case 'attach': return t('goals.act.attach')
      case 'setDate': return t('goals.act.setDate')
      default: return t('goals.act.edit')
    }
  }
  return (
    <div className={b.desk}>
      <section key={shown.id} className={`${b.third} ${s.story} ${leaving ? b.leave : ''}`} data-tour="goals-story">
        <div className={`${b.strap} ${b.wipe}`}>
          <span className={`${b.tag} ${isLate(shown) ? b.late : ''}`}>{tag}</span>
          {shown.total > 0 && <span className={b.where}>{t('goals.progressOf', { done: shown.done, total: shown.total })}</span>}
        </div>
        <div className={`${b.head} ${s.head} ${b.wipe}`} style={{ '--d': '.06s' }}>
          <h1 className={`${b.rise} ${shown.name.length > 46 ? b.long : ''}`} style={{ '--d': '.18s' }}>{shown.name}</h1>
        </div>
        {shown.total > 0 && <Track goal={shown} now={now} onDate={() => onAct('setDate', shown)} />}
        <div className={`${s.acts} ${b.wipe}`} style={{ '--d': '.16s' }}>
          <p>{sayOf(shown, t)}</p>
          <div>
            {actionsOf(shown).map(key => (key === 'left'
              ? <Link key={key} to={href(shown)}>{label(key)}</Link>
              : <button key={key} type="button" disabled={busy} onClick={e => onAct(key, shown, e.currentTarget)}>{label(key)}</button>
            ))}
          </div>
        </div>
      </section>
      <p className={b.sr} aria-live="polite">{`${tag}. ${shown.name}`}</p>
      <section className={`${b.order} ${s.order}`} aria-label={t('goals.open')} onKeyDown={walk} data-tour="goals-list">
        <header>
          <span>{t('goals.open')}</span>
          <button type="button" onClick={onNew} data-tour="goals-new">{t('goals.new')}</button>
        </header>
        {groups.map(g => (
          <div key={g.key}>
            <h2 className={g.key === 'needs' ? b.need : undefined}><span>{t(`goals.group.${g.key}`)}</span><span>{g.goals.length}</span></h2>
            <ol>
              {g.goals.map(x => {
                const on = x.id === goal.id
                return (
                  <li key={x.id}>
                    <button type="button" data-row data-goal={x.id} aria-current={on || undefined} className={`${b.it} ${s.it} ${on ? b.on : ''}`} onClick={() => onSelect(x.id)}>
                      <span>{x.name}</span>
                      <em className={isLate(x) ? b.lateInk : undefined}>{shortOf(x, t, now)}</em>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        ))}
      </section>
    </div>
  )
}
