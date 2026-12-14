import { isOverdue } from '../../utils/overdue'
import { formatDate } from './utils'
import { useShareT } from './shareLang'
import s from './ShareNow.module.css'

const MAX_ACTIVE = 8

function ActiveWork({ projects }) {
  const { t, lang } = useShareT()
  const now = new Date()
  const active = projects.flatMap(p =>
    (p.tasks || []).filter(x => x.status === 'in_progress').map(x => ({ ...x, project: p.name })),
  )
  // Late work first, then whatever is due soonest; undated work last.
  active.sort((a, b) => {
    const lateA = isOverdue(a, now), lateB = isOverdue(b, now)
    if (lateA !== lateB) return lateA ? -1 : 1
    if (!a.due_date !== !b.due_date) return a.due_date ? -1 : 1
    return (a.due_date || '').localeCompare(b.due_date || '')
  })

  return (
    <div className={s.panel}>
      <div className={s.heading}>{t('share.now.inProgress')} <b>{active.length}</b></div>
      <ul className={s.active}>
        {active.slice(0, MAX_ACTIVE).map(task => {
          const late = isOverdue(task, now)
          const pct = task.progress_pct ?? (task.subtask_count
            ? Math.round(task.subtasks.filter(x => x.status === 'done').length / task.subtask_count * 100)
            : null)
          return (
            <li key={task.id}>
              <span className={s.title} title={task.title}>{task.title}</span>
              <span className={s.project}>{task.project}</span>
              {/* No measure is not 0%: an empty track would say the second. */}
              {pct == null ? <span /> : (
                <span className={s.meter} aria-label={`${pct}%`}>
                  <span style={{ width: `${pct}%` }} />
                </span>
              )}
              <span className={late ? `${s.due} ${s.late}` : s.due}>
                {task.due_date ? formatDate(task.due_date, lang) : '—'}
              </span>
            </li>
          )
        })}
        {active.length > MAX_ACTIVE && (
          <li className={s.more}>{t('share.now.moreBelow', { count: active.length - MAX_ACTIVE })}</li>
        )}
      </ul>
    </div>
  )
}

// What is moving right now. Drawn only when something is: an empty box announcing
// "nothing in progress" took the best place on the panel to say nothing. The
// per-project bars that used to sit beside it were the project cards' own figures
// again, one panel apart, and are gone.
export default function ShareNow({ projects }) {
  const { t } = useShareT()
  const moving = projects.some(p => (p.tasks || []).some(x => x.status === 'in_progress'))
  if (!moving) return null
  return (
    <section className={s.now} aria-label={t('share.now.label')}>
      <ActiveWork projects={projects} />
    </section>
  )
}
