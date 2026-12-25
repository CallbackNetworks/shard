import { useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { getProjects } from '../../api/client'
import { qk } from '../../api/queryKeys'
import useRidge from '../../scene/useRidge'
import { isOverdue } from '../../utils/overdue'
import { foldTasks, workOf } from '../../utils/workUnits'
import AncestryTrail from '../shared/AncestryTrail'
import s from './ProjectScene.module.css'

const COLLAPSED = 104

/**
 * A project's opening: its name, what is wrong with it in one sentence, and its own
 * mountain, the same one it stands as on the Overview (ADR-0176).
 *
 * It folds into a strip as the page scrolls, and the picture stays with it, so a row
 * hovered far down the list still finds its day on the axis. `hot` is that row.
 */
export default function ProjectScene({ project, hot, children }) {
  const { t, i18n } = useTranslation()
  const root = useRef(null)
  const about = useRef(null)
  const state = useRef(null)
  const { data: projects = [] } = useQuery({ queryKey: qk.projects(), queryFn: getProjects })

  // The page has fresher tasks than the shared list does after an edit, and the range
  // is only needed to know where this project stands in it.
  const range = useMemo(
    () => projects.filter(p => p.status === 'active' || p.id === project.id).map(p => (p.id === project.id ? { ...p, tasks: project.tasks, nested_tasks: project.nested_tasks } : p)),
    [projects, project.id, project.tasks, project.nested_tasks],
  )
  const locale = i18n?.language
  const labels = useMemo(() => ({ locale }), [locale])
  const { host, svg, tags, stage, land } = useRidge({
    projects: range, only: project.id, mode: 'peak', labels, selected: project.id,
  })
  const hasPeak = land.rows.length > 0

  const tasks = useMemo(() => workOf({ tasks: project.tasks, nested_tasks: project.nested_tasks }), [project.tasks, project.nested_tasks])
  const day = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale || undefined, { day: 'numeric', month: 'short' })
    return iso => f.format(new Date(iso))
  }, [locale])
  // Counted the way the Overview's row for this project counts (ADR-0183): a task stands
  // for its subtasks. The dots on the axis are still one per row, as the list below is.
  const units = foldTasks(tasks)
  const late = units.filter(u => u.reason === 'overdue')
  const failed = units.filter(u => u.reason === 'failed')
  const moving = units.filter(u => u.inProgress).length
  const oldest = late.map(u => u.reasonDate).sort((a, b) => Date.parse(a) - Date.parse(b))[0]

  useEffect(() => {
    stage.current?.setDots(tasks
      .filter(task => task.due_date && (isOverdue(task) || task.status === 'failed'))
      .map(task => ({ id: task.id, t: Date.parse(task.due_date), failed: task.status === 'failed', label: day(task.due_date) })))
  }, [tasks, day, stage])
  useEffect(() => { stage.current?.setHot(hot) }, [hot, stage])

  // How tall the header has to be for the description and the sentence not to meet.
  useEffect(() => {
    const el = root.current, line = state.current
    if (!el || !line || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => {
      const top = about.current ? about.current.offsetTop + about.current.offsetHeight : 150
      const need = `${Math.ceil(top + 16 + line.offsetHeight + (parseFloat(getComputedStyle(line).bottom) || 0))}px`
      if (el.style.getPropertyValue('--need') === need) return
      el.style.setProperty('--need', need)
      // The picture and the fold both go by the header's height.
      window.dispatchEvent(new Event('resize'))
    }
    const watch = new ResizeObserver(measure)
    watch.observe(line)
    if (about.current) watch.observe(about.current)
    measure()
    return () => watch.disconnect()
  }, [project.description])

  useEffect(() => {
    const main = document.getElementById('main-content'), el = root.current
    if (!main || !el) return undefined
    const fold = () => {
      const room = el.offsetHeight - COLLAPSED, y = Math.max(0, Math.min(room, main.scrollTop))
      el.style.setProperty('--y', `${y}px`)
      el.style.setProperty('--fold', room > 0 ? y / room : 0)
      stage.current?.setFold(room > 0 ? y / room : 0)
    }
    fold()
    main.addEventListener('scroll', fold, { passive: true })
    window.addEventListener('resize', fold)
    return () => { main.removeEventListener('scroll', fold); window.removeEventListener('resize', fold) }
  }, [stage, hasPeak])

  const elsewhere = project.total_tasks - project.direct_task_count
  return (
    <header ref={root} className={`${s.scene}${hasPeak ? '' : ` ${s.plain}`}`} data-scene-root>
      <div className={s.pinned}>
        <div className={s.canvas} ref={host} aria-hidden="true" />
        {/* The shade goes under the axis: on a phone it covers most of the scene, and the
            month labels were washed out with the land. */}
        <div className={s.shade} />
        <svg className={s.lines} ref={svg} aria-hidden="true" />
        <div ref={tags} hidden />
        <div className={s.back} data-keep>
          <Link to="/">{t('dashboard.title')}</Link>
          <AncestryTrail nodeId={project.id} className={s.trail} />
        </div>
        <h1 className={project.name.length > 26 ? s.long : undefined} data-keep>{project.name}</h1>
        {project.description && <p className={s.about} ref={about} data-keep>{project.description}</p>}
        <div className={s.actions} data-keep>{children}</div>
      </div>
      <p className={s.state} ref={state} data-tour="project-progress" data-clear>
        {project.status === 'archived' && <>{t('archived')}. </>}
        {late.length > 0 && <><b className={s.late}>{t('scene.late', { count: late.length })}</b>{t('scene.oldest', { date: day(oldest) })} </>}
        {failed.length > 0 && <><b className={s.failed}>{t('scene.failed', { count: failed.length })}</b>{t('scene.stop')} </>}
        {moving > 0 ? t('scene.moving', { count: moving }) : t('scene.nothingMoving')}{' '}
        <span className={s.quiet}>
          {project.total_tasks ? t('scene.doneOf', { done: project.done_tasks ?? 0, total: project.total_tasks }) : t('scene.noTasks')}
          {/* Counts roll up the whole subtree (ADR-0065), so say when part of the work
              is not on the list below. */}
          {elsewhere > 0 && `, ${t('project.inSubContainers', { count: elsewhere })}`}
        </span>
      </p>
    </header>
  )
}
