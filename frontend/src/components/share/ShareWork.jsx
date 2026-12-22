import { useState } from 'react'
import GuestNotes from './GuestNotes'
import { relativeTime, formatMinutes, formatDate } from './utils'
import { countOverdue, isOverdue } from '../../utils/overdue'
import { useShareT } from './shareLang'
import s from './ShareWork.module.css'

// What is open first, and what is finished last.
const RANK = { in_progress: 0, todo: 1, failed: 2, done: 3 }

function statusWord(status, t) {
  switch (status) {
    case 'done': return t('share.project.statusDone')
    case 'in_progress': return t('share.project.statusActive')
    case 'failed': return t('share.project.statusFailed')
    case 'todo': return t('share.project.statusTodo')
    // A status the page has no word for is printed as the data says it.
    default: return status
  }
}

function when(task, t) {
  if (!task.due_date || task.status === 'done' || task.status === 'failed') return null
  if (!isOverdue(task)) return relativeTime(task.due_date, t)
  const days = Math.floor((Date.now() - new Date(task.due_date)) / 86400000)
  return days > 0 ? t('share.work.lateBy', { count: days }) : t('share.project.overdueTag')
}

function Details({ task, share }) {
  const { t, lang } = useShareT()
  const facts = [
    task.start_date && `${t('share.project.start')} ${formatDate(task.start_date, lang)}`,
    task.due_date && `${t('share.project.due')} ${formatDate(task.due_date, lang)}`,
    task.progress_pct != null && `${task.progress_pct}%`,
    (task.time_estimate || task.time_spent) && `${t('share.project.time')} ${formatMinutes(task.time_spent || 0)}${task.time_estimate ? ` / ${t('share.project.estimate', { time: formatMinutes(task.time_estimate) })}` : ''}`,
  ].filter(Boolean)
  const names = list => list.map(d => d.title || d.id).join(', ')
  return (
    <div className={s.details}>
      {task.description && <p>{task.description}</p>}
      {facts.length > 0 && <p className={s.quiet}>{facts.join('   ')}</p>}
      {task.blocked_by?.length > 0 && <p className={s.quiet}>{t('share.project.blockedBy', { list: names(task.blocked_by) })}</p>}
      {task.blocking?.length > 0 && <p className={s.quiet}>{t('share.project.blocking', { list: names(task.blocking) })}</p>}
      {task.subtasks?.length > 0 && (
        <ul>
          {task.subtasks.map(sub => (
            <li key={sub.id}><span className={sub.status === 'done' ? s.done : undefined}>{sub.title}</span><em>{statusWord(sub.status, t)}</em></li>
          ))}
        </ul>
      )}
      {share.enabled && <GuestNotes token={share.token} projectId={share.projectId} taskId={task.id} notes={task.comments} />}
    </div>
  )
}

function Row({ task, share }) {
  const { t } = useShareT()
  const [open, setOpen] = useState(false)
  const has = share.enabled || task.description || task.start_date || task.time_estimate || task.time_spent ||
    task.progress_pct != null || task.subtasks?.length || task.blocked_by?.length || task.blocking?.length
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
      {has
        ? <button type="button" className={s.line} aria-expanded={open} onClick={() => setOpen(v => !v)}>{line}</button>
        : <div className={s.line}>{line}</div>}
      {open && <Details task={task} share={share} />}
    </li>
  )
}

/** One project's work, as a visitor reads it: a sentence, then the tasks themselves. */
export default function ShareWork({ project, token, guestNotesEnabled }) {
  const { t, lang } = useShareT()
  const tasks = [...(project.tasks || [])].sort((a, b) => (RANK[a.status] ?? 1) - (RANK[b.status] ?? 1))
  const late = countOverdue(tasks)
  const failed = tasks.filter(x => x.status === 'failed').length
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
