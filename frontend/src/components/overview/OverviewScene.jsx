import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import useRidge from '../../scene/useRidge'
import { countOverdue } from '../../utils/overdue'
import { pickNextUp } from '../../utils/commandCenter'
import { nodeHref, taskHref } from '../../utils/nodeHref'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'
import { reasonLabel, reasonTone } from './reasonLabel'
import s from './OverviewScene.module.css'

const QUEUE = 5

function isTyping(target) {
  const tag = target?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable
}

// Seeded and imported titles often repeat the project they are in ("Payments: fix
// the queue"); beside the project's own name that reads twice.
function shortTitle(task) {
  const bare = (task.projectName || '').replace(/^\[[^\]]*\]\s*/, '')
  const title = task.title.replace(/^\[[^\]]*\]\s*/, '')
  if (!bare || !title.toLowerCase().startsWith(`${bare.toLowerCase()}: `)) return title
  const rest = title.slice(bare.length + 2)
  return rest[0].toUpperCase() + rest.slice(1)
}

/**
 * The first screen of the Overview: one thing to do, said once and large, over the
 * land that everything late has piled up into (ADR-0176).
 *
 * The four after it wait on the right. Choosing one makes it the statement and turns
 * the picture to its project; the statement itself is the link into the task. Every
 * count is the same `deriveCommandCenter` figure the lists below are built from.
 */
export default function OverviewScene({ projects, command }) {
  const { t, i18n } = useTranslation()
  const typeByKey = useNodeTypeMap()
  const projectHref = id => nodeHref({ id, type: 'project' }, typeByKey)
  const { metrics, nextUp } = command
  const [scope, setScope] = useState(null)
  const [chosen, setChosen] = useState(null)
  const listRef = useRef(null)
  const titleRef = useRef(null)

  const pool = scope ? nextUp.filter(task => task.projectId === scope) : nextUp
  const queue = pickNextUp(pool, QUEUE)
  const current = queue.find(task => task.id === chosen) || queue[0] || null
  const rest = queue.filter(task => task !== current)
  const scoped = scope ? projects.find(p => p.id === scope) : null

  const labels = useMemo(() => ({
    today: t('scene.today'),
    locale: i18n?.language,
    rows: Object.fromEntries(projects.map(p => {
      const late = countOverdue(p.tasks)
      const failed = (p.tasks || []).filter(task => task.status === 'failed').length
      const open = (p.tasks || []).filter(task => task.status !== 'done' && task.status !== 'failed').length
      const said = late ? t('scene.late', { count: late }) : t('scene.open', { count: open })
      // Under the name only what is late: that line is orange, and failed is not late.
      const all = failed ? `${said}${t('scene.comma')}${t('scene.failed', { count: failed })}` : said
      return [p.id, { name: p.name, count: late || open, calm: !late, note: said, full: `${p.name}, ${all}` }]
    })),
  }), [projects, t, i18n?.language])

  const pick = (id, isShown) => {
    // The lit mountain is already the one being talked about, so pressing it again
    // narrows the words to it; any other mountain moves the light there.
    setChosen(null)
    setScope(isShown && scope === id ? null : id)
  }
  const { host, svg, tags } = useRidge({
    projects, mode: 'range', labels, onPick: pick,
    selected: scope || current?.projectId || null,
    wide: !scope && current === queue[0],
  })

  // `j`/`k` walk the rows from anywhere on the page (ADR-0174).
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (e.key === 'Escape' && scope) { setScope(null); setChosen(null); return }
      if (e.key !== 'j' && e.key !== 'k') return
      const rows = [titleRef.current, ...(listRef.current?.querySelectorAll('[data-row]') || [])].filter(Boolean)
      if (!rows.length) return
      const at = rows.indexOf(document.activeElement)
      e.preventDefault()
      rows[e.key === 'j' ? Math.min(rows.length - 1, at + 1) : Math.max(0, at - 1)].focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [scope])

  // A plain click brings the row up; a modified one still opens it like any link.
  const bringUp = (e, task) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return
    e.preventDefault()
    setChosen(task.id)
    titleRef.current?.focus({ preventScroll: true })
  }

  const title = current ? shortTitle(current) : t('scene.clear')
  return (
    <section className={s.scene} data-scene-root aria-label={t('dashboard.title')}>
      <div className={s.canvas} ref={host} aria-hidden="true" />
      <svg className={s.lines} ref={svg} aria-hidden="true" />
      <div className={s.tags} ref={tags} />

      <p className={s.sum} data-tour="stat-cards">
        <span>
          {metrics.overdue > 0
            ? <Link to="?tab=tasks&only=overdue">{t('scene.late', { count: metrics.overdue })}</Link>
            : t('scene.nothingLate')}
          {metrics.failed > 0 && <>{t('scene.comma')}<Link to="?tab=tasks&only=failed">{t('scene.failed', { count: metrics.failed })}</Link></>}
        </span>
        <span className={s.sumQuiet}>
          {metrics.dueSoon > 0
            ? <Link to="?tab=tasks&only=due_week">{t('scene.dueWeek', { count: metrics.dueSoon })}</Link>
            : t('scene.nothingDue')}
        </span>
      </p>

      <div className={s.band} data-band data-tour="next-up">
        <div className={s.statement}>
          <p className={s.why}>
            {current ? (
              <>
                <span className={s[reasonTone(current.reason)]}>{reasonLabel(current, t)}</span>
                <Link to={projectHref(current.projectId)} className={s.where}>{current.projectName}</Link>
              </>
            ) : scoped && <Link to={projectHref(scoped.id)} className={s.where}>{scoped.name}</Link>}
          </p>
          <h1 className={title.length > 34 ? s.long : undefined}>
            <span key={current?.id || 'clear'} className={s.wipe}>
              {current ? <Link ref={titleRef} to={taskHref(current)}>{title}</Link> : title}
            </span>
          </h1>
        </div>
        <ul className={s.next} ref={listRef}>
          {rest.map(task => (
            <li key={task.id}>
              <Link data-row to={taskHref(task)} onClick={e => bringUp(e, task)}>
                <span>{shortTitle(task)}{!scope && shortTitle(task) !== task.title && <i>{t('scene.comma')}{task.projectName}</i>}</span>
                <em className={s[reasonTone(task.reason)]}>{reasonLabel(task, t)}</em>
              </Link>
            </li>
          ))}
          {scope ? (
            <li className={s.more}>
              <button type="button" onClick={() => { setScope(null); setChosen(null) }}>{t('scene.allProjects')}</button>
            </li>
          ) : nextUp.length > queue.length && (
            <li className={s.more}>
              <Link to="?tab=tasks&only=next_up">{t('dashboard.nextUpMore', { count: nextUp.length })}</Link>
            </li>
          )}
        </ul>
      </div>
    </section>
  )
}
