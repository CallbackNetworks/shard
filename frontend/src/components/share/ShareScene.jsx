import { useMemo } from 'react'
import { landFrom } from '../../scene/terrain'
import useRidge, { named } from '../../scene/useRidge'
import { ShareLangSwitch, useShareT } from './shareLang'
import { whole } from './utils'
import s from '../overview/OverviewScene.module.css'
import own from './ShareScene.module.css'

const open = task => task.status !== 'done' && task.status !== 'failed'

/**
 * What a visitor meets: the same land the owner works over, and one sentence saying
 * where things stand (ADR-0178). Everything else is a door on the right.
 *
 * The land is the owner's (ADR-0176): raised by late work, or by when work was added
 * while little is late, and a share with nothing left to do is flat ground.
 */
export default function ShareScene({ identity, projects, range, summary, now, doors, cover = 0, onProject }) {
  const { t, lang } = useShareT()
  // Each mountain stands where it stands on its own page (ADR-0195): the server has
  // placed it among all the owner's, which this page was not given.
  const day = now.toDateString()
  const given = useMemo(
    () => named(landFrom(range, projects.map(p => ({ id: p.id, name: p.name, ...p.land })), new Date(day)), new Date(day)),
    [range, projects, day],
  )
  const labels = useMemo(() => ({
    today: t('scene.today'),
    // The page is already headed with the name of the only project on it.
    nameless: projects.length === 1,
    locale: lang,
    rows: Object.fromEntries(projects.map(p => {
      const late = p.late_tasks || 0, left = (p.tasks || []).filter(open).length
      const note = late ? t('scene.late', { count: late }) : t('scene.open', { count: left })
      return [p.id, { name: p.name, count: late || left, calm: !late, note, full: `${p.name}, ${note}` }]
    })),
  }), [projects, t, lang])
  const worst = [...projects].sort((a, b) => (b.late_tasks || 0) - (a.late_tasks || 0))[0]
  const { host, svg, tags } = useRidge({
    given, mode: 'range', look: null, labels,
    // Nothing on this page speaks of one project, so without a mountain of its own the
    // latest one is lit.
    selected: given.land.rows.some(r => r.id === worst?.id) ? worst.id : null, wide: true, cover, onPick: onProject,
  })

  const title = identity?.name || t('share.loading')
  const gap = lang === 'en' ? ' ' : ''
  // With no due date anywhere, that nothing is past one says nothing.
  const dated = projects.some(p => p.tasks?.some(x => x.due_date))
  const when = now.toLocaleDateString(lang, { month: 'long', day: 'numeric' })
  return (
    <header className={`${s.scene} ${own.scene} ${cover ? own.beside : ''}`} style={cover ? { '--cover': `${cover}px` } : undefined} data-scene-root>
      <div className={s.canvas} ref={host} aria-hidden="true" />
      <svg className={s.lines} ref={svg} aria-hidden="true" />
      <div className={s.tags} ref={tags} />
      <div className={own.top}>
        <span className={own.kicker}><span>{t('share.hero.kicker')}</span><span>{t('share.hero.kickerShort')}</span></span>
        <span className={own.end}><span className={own.when}>{when}</span><ShareLangSwitch /></span>
      </div>
      <div className={`${s.band} ${own.band}`} data-band>
        <div className={`${s.statement} ${own.statement}`}>
          <h1 className={title.length > 26 ? s.long : undefined}>{title}</h1>
          <p className={own.lede}>
            {t('share.hero.done', { done: summary.done_tasks, count: summary.total_tasks }).replace(/\d+ \/ \d+ (?=\p{Script=Han})/gu, n => n.replaceAll(' ', '\u00a0'))}
            {projects.length > 1 ? whole(t('share.hero.across', { count: summary.total_projects })) : t('scene.stop')}
            {summary.overdue_tasks > 0
              ? <>{gap}<span className={s.late}>{whole(t('share.hero.overdue', { count: summary.overdue_tasks }))}</span></>
              : dated && <>{gap}{t('share.hero.nothingOverdue')}</>}
            {summary.failed_tasks > 0 && <>{gap}<span className={s.failed}>{whole(t('share.hero.failed', { count: summary.failed_tasks }))}</span></>}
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
