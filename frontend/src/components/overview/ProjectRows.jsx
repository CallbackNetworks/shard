import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { getFinishedByProject } from '../../api/client'
import { qk } from '../../api/queryKeys'
import useKeptScroll from '../../hooks/useKeptScroll'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'
import { nodeHref } from '../../utils/nodeHref'
import { PAGE, projectRows, sum } from '../../utils/overviewRows'
import FinishedLine from './FinishedLine'
import b from '../bulletin/Bulletin.module.css'
import s from './Overview.module.css'

/**
 * Every project as a row, the ones in trouble first (ADR-0183): whose it is, what it has
 * finished lately, how far along it is, and what in it is late or failed. The last three
 * can each be what the list is ordered by. A project with no tasks has nothing to say in
 * any column, so those wait behind one line at the end, and so do the archived ones.
 */
export default function ProjectRows({ projects, archived, owners, now, sort, onSort, form, onNew, note }) {
  const { t } = useTranslation()
  const types = useNodeTypeMap()
  const list = useKeptScroll()
  const [idle, setIdle] = useState(false)
  const [old, setOld] = useState(false)
  const [all, setAll] = useState(false)
  const { data: finished } = useQuery({ queryKey: qk.finishedByProject(), queryFn: getFinishedByProject, staleTime: 60000 })
  const { work, none } = useMemo(() => projectRows(projects, { sort, now, finished: finished?.projects }), [projects, sort, now, finished])
  const most = Math.max(4, ...work.map(p => sum(p.days)))
  const shown = all ? work : work.slice(0, PAGE)

  const row = (p, note) => {
    const flat = !p.days?.some(Boolean)
    return (
      <Link key={p.id} className={`${s.project} ${flat ? s.flat : ''} ${note ? s.quiet : ''}`} to={nodeHref({ id: p.id, type: 'project' }, types)}>
        <b>{p.name}</b>
        <small>{owners[p.id] || ''}</small>
        {note ? <i /> : <FinishedLine days={p.days} most={most} />}
        <span className={s.done}>{note || t('overview.doneOf', { done: p.done, total: p.total })}{!note && <span className={b.sr}> {t('overview.doneWord')}</span>}</span>
        {p.late ? <span className={s.late}>{p.late}<u> {t('overview.lateWord')}</u></span> : <i />}
        {p.failed ? <span className={s.failed}>{p.failed}<u> {t('overview.failedWord')}</u></span> : <i />}
      </Link>
    )
  }
  const head = (key, name) => (
    <button type="button" data-sort={key} aria-pressed={sort === key} onClick={() => onSort(key)}>{name}</button>
  )
  return (
    <section className={s.board} ref={list}>
      <div className={s.top}>
        <h1 tabIndex={-1}>{t('overview.projects')}</h1>
        {!form && <button type="button" className={s.link} data-tour="new-project" onClick={onNew}>{t('overview.newProject')}</button>}
      </div>
      {note}
      {form}
      {work.length > 0 && (
        <>
          <p className={s.legend}>{t('overview.legend')}</p>
          <div className={s.heads}>
            <span>{t('overview.colProject')}</span><span>{t('overview.colOwner')}</span><span>{t('overview.colFinished')}</span>
            {head('done', t('overview.colDone'))}{head('late', t('overview.colLate'))}{head('failed', t('overview.colFailed'))}
          </div>
          {shown.map(p => row(p))}
        </>
      )}
      {shown.length < work.length && (
        <p className={s.rest}><button type="button" className={s.link} onClick={() => setAll(true)}>{t('overview.showAll', { count: work.length })}</button></p>
      )}
      {idle && none.map(p => row(p, t('scene.noTasks')))}
      {none.length > 0 && (
        <p className={s.rest}>{t('overview.noTasksYet', { count: none.length })}<button type="button" className={s.link} aria-expanded={idle} onClick={() => setIdle(v => !v)}>{idle ? t('overview.hide') : t('overview.show')}</button></p>
      )}
      {old && archived.map(p => row(p, t('archived')))}
      {archived.length > 0 && (
        <p className={s.rest}>{t('overview.archived', { count: archived.length })}<button type="button" className={s.link} aria-expanded={old} onClick={() => setOld(v => !v)}>{old ? t('overview.hide') : t('overview.show')}</button></p>
      )}
    </section>
  )
}
