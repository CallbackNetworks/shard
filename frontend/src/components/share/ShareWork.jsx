import { useState } from 'react'
import GuestNotes from './GuestNotes'
import TaskDetails, { hasDetails, statusWord } from './TaskDetails'
import { relativeTime, formatDate } from './utils'
import { isOverdue, daysLate } from '../../utils/overdue'
import { useShareT } from './shareLang'
import s from './ShareWork.module.css'

// What is open first, and what is finished last.
const RANK = { in_progress: 0, todo: 1, failed: 2, done: 3 }

function when(task, t) {
  if (!task.due_date || task.status === 'done' || task.status === 'failed') return null
  if (!isOverdue(task)) return relativeTime(task.due_date, t)
  return t('share.work.lateBy', { count: daysLate(task) })
}

function Row({ task, share }) {
  const { t } = useShareT()
  const [open, setOpen] = useState(false)
  const about = [
    statusWord(task.status, t),
    task.priority === 'high' && t('share.project.priorityHigh'),
    ...(task.labels || []).map(l => l.name),
    task.subtask_count > 0 && t('share.project.subCount', { count: task.subtask_count }),
    task.comment_count > 0 && t('share.project.commentCount', { count: task.comment_count }),
  ].filter(Boolean)
  const line = (
    <>
      <span className={task.status === 'done' ? s.done : undefined} data-ask={`task:${task.title}`}>{task.title}</span>
      <em className={isOverdue(task) ? s.late : undefined}>{when(task, t)}</em>
      <small className={task.status === 'failed' ? s.failed : undefined}>{about.join(t('scene.comma'))}</small>
    </>
  )
  return (
    <li className={s.row}>
      {share.enabled || hasDetails(task)
        ? <button type="button" className={s.line} aria-expanded={open} onClick={() => setOpen(v => !v)}>{line}</button>
        : <div className={s.line}>{line}</div>}
      {open && <TaskDetails task={task} share={share} />}
    </li>
  )
}

/** One project's work, as a visitor reads it: a sentence, then the tasks themselves. */
export default function ShareWork({ project, token, guestNotesEnabled }) {
  const { t, lang } = useShareT()
  const tasks = [...(project.tasks || [])].sort((a, b) => (RANK[a.status] ?? 1) - (RANK[b.status] ?? 1))
  const late = project.late_tasks || 0
  const failed = project.failed_tasks || 0
  const gap = lang === 'en' ? ' ' : ''
  const cycle = project.active_cycle
  return (
    <section className={s.root} data-ask={`project:${project.name}`}>
      <h2>{project.name}</h2>
      <p className={s.lede}>
        {project.total_tasks > 0
          ? <>{t('share.hero.done', { done: project.done_tasks, count: project.total_tasks })}{t('scene.stop')}</>
          : t('share.project.noTasks')}
        {late > 0 && <>{gap}<span className={s.late}>{t('share.hero.overdue', { count: late })}</span></>}
        {failed > 0 && <>{gap}<span className={s.failed}>{t('share.hero.failed', { count: failed })}</span></>}
      </p>
      {project.description && <p className={s.about}>{project.description}</p>}
      {cycle && (
        <p className={s.about}>
          {cycle.name}{cycle.start_date && cycle.end_date ? `${t('scene.comma')}${formatDate(cycle.start_date, lang)} – ${formatDate(cycle.end_date, lang)}` : ''}{t('scene.comma')}{Math.round(cycle.progress)}%
        </p>
      )}
      {project.repo_url && <a href={project.repo_url} target="_blank" rel="noopener noreferrer">{project.repo_url.replace(/^https?:\/\//, '')}</a>}
      <ul className={s.list}>
        {tasks.map(task => <Row key={task.id} task={task} share={{ token, projectId: project.id, enabled: !!guestNotesEnabled }} />)}
      </ul>
      {guestNotesEnabled && (
        <div className={s.notes}>
          <h3>{t('share.project.projectNotes', { count: (project.notes || []).length })}</h3>
          <GuestNotes token={token} projectId={project.id} notes={project.notes} />
        </div>
      )}
    </section>
  )
}
