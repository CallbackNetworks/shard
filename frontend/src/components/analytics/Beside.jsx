import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { projectRows } from '../../utils/workHistory'
import { duration, kept } from './words'
import b from '../bulletin/Bulletin.module.css'
import s from './Analytics.module.css'

/**
 * The projects behind a chart. Pressing one narrows every angle to it; again lets go. The
 * last row holds the ones there was no room for, and opens them in the height the table
 * already has, so the picture above does not move.
 */
export function Projects({ projects, view, chosen, onChoose, most }) {
  const { t } = useTranslation()
  const list = useRef(null), next = useRef(null)
  const [tall, setTall] = useState(null), whole = tall != null
  const { rows, rest } = projectRows(projects, view, chosen, whole ? projects.length : most)
  // The row that was pressed is gone: reading goes on from where its projects begin.
  useEffect(() => {
    if (next.current == null) return
    const row = list.current?.querySelectorAll('button')[next.current]
    next.current = null
    if (!row) return
    row.focus({ preventScroll: whole })
    if (whole) list.current.scrollTop = row.offsetTop - list.current.offsetTop
  }, [whole])
  const open = () => { next.current = rows.length; setTall(list.current.offsetHeight) }
  const close = () => { next.current = most - 1; setTall(null) }
  const pile = view === 'pile'
  // A failed task is gone from the pile as well. With any about, the column says "closed" and
  // counts both, so a row still adds up to the headline it is pressed for.
  const out = projects.some(p => p.recent.failed) ? 'closed' : 'finished'
  const cells = r => (pile ? [['cameIn', r.recent.came_in], [out, r.recent.finished + r.recent.failed], ['openNow', r.open]] : [['finished', r.finished], ['pastMonth', r.past_month]])
  const heads = pile ? ['cameIn', out, 'openNow'] : ['finished', 'pastMonth']
  const numbers = r => cells(r).map(([key, count]) => (
    <em key={key} className={count ? undefined : s.zero}><span className={b.sr}>{t('analytics.rows.cell', { name: t(`analytics.rows.${key}`) })}</span>{count}</em>
  ))
  if (!rows.length) return null
  return (
    <section className={`${b.order} ${s.table} ${pile ? '' : s.two}`} aria-label={t('analytics.rows.label')} data-tour="analytics-projects">
      <header aria-hidden="true"><span>{t(pile ? 'analytics.rows.fourWeeks' : 'analytics.rows.byProject')}</span>{heads.map(key => <span key={key}>{t(`analytics.rows.${key}`)}</span>)}</header>
      <ol ref={list} className={whole ? s.all : undefined} style={whole ? { '--tall': `${tall}px` } : undefined}>
        {rows.map(r => (
          <li key={r.id}>
            <button type="button" className={s.row} data-project={r.id} aria-pressed={chosen === r.id} onClick={() => onChoose(chosen === r.id ? null : r.id)}><b>{r.name}</b>{numbers(r)}</button>
          </li>
        ))}
        {rest && <li><button type="button" className={`${s.row} ${s.others}`} aria-expanded="false" onClick={open}><b>{kept(t('analytics.rows.others', { count: rest.count }))}</b>{numbers(rest)}</button></li>}
        {whole && <li><button type="button" className={`${s.row} ${s.others}`} aria-expanded="true" onClick={close}><b>{t('analytics.rows.fewer')}</b></button></li>}
      </ol>
    </section>
  )
}

/** What to plan for next time, by the same groups the headline names. */
export function Plan({ plan }) {
  const { t } = useTranslation()
  if (!plan.length) return null
  const split = plan.some(p => p.group !== 'all')
  return (
    <section className={`${b.order} ${s.table} ${split ? s.plan : s.one}`} aria-label={t('analytics.plan.label')} data-tour="analytics-projects">
      <header aria-hidden="true"><span>{t('analytics.plan.say')}</span><span>{t('analytics.plan.plan')}</span>{split && <span>{t('analytics.plan.goingBy')}</span>}</header>
      <ol>
        {plan.map(p => (
          <li key={p.said}>
            <div className={s.row}>
              <b><span className={b.sr}>{t('analytics.plan.say')} </span>{duration(p.said, t)}</b>
              <em><span className={b.sr}>{t('analytics.plan.plan')} </span>{duration(p.plan, t)}</em>
              {split && <em className={s.zero}>{t(`analytics.plan.${p.group}`)}</em>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
