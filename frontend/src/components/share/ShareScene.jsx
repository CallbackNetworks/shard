import { useMemo } from 'react'
import useRidge from '../../scene/useRidge'
import { countOverdue } from '../../utils/overdue'
import { ShareLangSwitch, useShareT } from './shareLang'
import s from '../overview/OverviewScene.module.css'
import own from './ShareScene.module.css'

// One project alone is stood closer to; several share the whole width.
const ALONE = { at: 0.56, zoom: 1.45 }
const open = task => task.status !== 'done' && task.status !== 'failed'

/**
 * What a visitor meets: the same land the owner works over, and one sentence saying
 * where things stand (ADR-0178). Everything else is a door on the right.
 *
 * The land is raised by late work. Where nothing is late it is raised by what is still
 * open, by when it last moved, and a share with nothing left to do is flat ground.
 */
export default function ShareScene({ identity, projects, summary, now, doors, onProject }) {
  const { t, lang } = useShareT()
  const sky = useMemo(() => projects.map(p => ({
    ...p,
    // The public payload does not carry when a task was written down.
    tasks: (p.tasks || []).map(task => ({ ...task, created_at: task.start_date || task.updated_at })),
  })), [projects])
  const labels = useMemo(() => ({
    today: t('scene.today'),
    // The page is already headed with the name of the only project on it.
    nameless: projects.length === 1,
    locale: lang,
    rows: Object.fromEntries(projects.map(p => {
      const late = countOverdue(p.tasks), left = (p.tasks || []).filter(open).length
      const note = late ? t('scene.late', { count: late }) : t('scene.open', { count: left })
      return [p.id, { name: p.name, count: late || left, calm: !late, note, full: `${p.name}, ${note}` }]
    })),
  }), [projects, t, lang])
  const alone = projects.length === 1
  const worst = [...projects].sort((a, b) => countOverdue(b.tasks) - countOverdue(a.tasks))[0]
  const { host, svg, tags } = useRidge({
    projects: sky, mode: 'range', look: alone ? ALONE : null, labels,
    selected: worst?.id ?? null, wide: true, onPick: onProject,
  })

  const title = identity?.name || t('share.loading')
  const gap = lang === 'en' ? ' ' : ''
  const when = now.toLocaleDateString(lang, { month: 'long', day: 'numeric' })
  return (
    <header className={`${s.scene} ${own.scene}`} data-scene-root>
      <div className={s.canvas} ref={host} aria-hidden="true" />
      <svg className={s.lines} ref={svg} aria-hidden="true" />
      <div className={s.tags} ref={tags} />
      <div className={own.top}>
        <span>{t('share.hero.kicker')}</span>
        <span className={own.end}><span className={own.when}>{when}</span><ShareLangSwitch /></span>
      </div>
      <div className={`${s.band} ${own.band}`} data-band>
        <div className={s.statement}>
          <h1 className={title.length > 26 ? s.long : undefined}>{title}</h1>
          <p className={own.lede}>
            {t('share.hero.done', { done: summary.done_tasks, count: summary.total_tasks })}
            {projects.length > 1 ? t('share.hero.across', { count: summary.total_projects }) : t('scene.stop')}{gap}
            {summary.overdue_tasks > 0
              ? <span className={s.late}>{t('share.hero.overdue', { count: summary.overdue_tasks })}</span>
              : t('share.hero.nothingOverdue')}
            {summary.failed_tasks > 0 && <>{gap}<span className={s.failed}>{t('share.hero.failed', { count: summary.failed_tasks })}</span></>}
          </p>
          {identity?.description && <p className={own.about}>{identity.description}</p>}
        </div>
        <ul className={s.next} aria-label={t('share.hero.sections')}>
          {doors.filter(Boolean).map(d => (
            <li key={d.key}>
              <button type="button" aria-pressed={!!d.pressed} onClick={d.onClick}><span>{d.label}</span><em>{d.count ?? ''}</em></button>
            </li>
          ))}
        </ul>
      </div>
    </header>
  )
}
