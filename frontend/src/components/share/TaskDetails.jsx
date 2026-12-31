import GuestNotes from './GuestNotes'
import { duration } from '../analytics/words'
import { formatDate } from './utils'
import { useShareT } from './shareLang'
import s from './TaskDetails.module.css'

export function statusWord(status, t) {
  switch (status) {
    case 'done': return t('share.project.statusDone')
    case 'in_progress': return t('share.project.statusActive')
    case 'failed': return t('share.project.statusFailed')
    case 'todo': return t('share.project.statusTodo')
    // A status the page has no word for is printed as the data says it.
    default: return status
  }
}

/** The tasks on one side of `task`, by name, and how many more this link does not show. */
const sides = (task, t) => {
  const line = (list, unshared) => [...(list || []).map(d => d.title), unshared?.length && t('share.project.unshared', { count: unshared.length })].filter(Boolean)
  return { first: line(task.blocked_by, task.status !== 'done' && task.unshared?.waits_for), after: line(task.blocking, task.status !== 'done' && task.unshared?.waited_by) }
}

/** Whether a task says more than its row does. */
export const hasDetails = task => !!(task.description || task.start_date || task.time_estimate || task.time_spent ||
  task.progress_pct != null || task.subtasks?.length || Object.values(sides(task, key => key)).some(line => line.length))

/** The rest of what a link says about a task, under the row that names it. The lines of `lead` come first. */
export default function TaskDetails({ task, share, lead = [] }) {
  const { t, lang } = useShareT()
  const facts = [
    task.start_date && t('share.project.start', { date: formatDate(task.start_date, lang) }),
    task.due_date && t('share.project.due', { date: formatDate(task.due_date, lang) }),
    task.progress_pct != null && `${task.progress_pct}%`,
    task.time_spent && t('share.project.spent', { time: duration(task.time_spent, t) }),
    task.time_estimate && t('share.project.estimate', { time: duration(task.time_estimate, t) }),
  ].filter(Boolean)
  const { first, after } = sides(task, t)
  const names = list => list.join(t('scene.comma'))
  return (
    <div className={s.details}>
      {lead.map((line, i) => <p key={i} className={s.quiet}>{line}</p>)}
      {task.description && <p>{task.description}</p>}
      {facts.length > 0 && <p className={`${s.quiet} ${s.facts}`}>{facts.map(fact => <span key={fact}>{fact}</span>)}</p>}
      {first.length > 0 && <p className={s.quiet}>{t('share.project.blockedBy', { list: names(first) })}</p>}
      {after.length > 0 && <p className={s.quiet}>{t('share.project.blocking', { list: names(after) })}</p>}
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
