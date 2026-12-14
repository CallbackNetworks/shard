import { isOverdue } from '../../utils/overdue'
import { formatDate } from './utils'
import s from './ShareNow.module.css'

const MAX_ACTIVE = 8

function ActiveWork({ projects }) {
  const now = new Date()
  const active = projects.flatMap(p =>
    (p.tasks || []).filter(t => t.status === 'in_progress').map(t => ({ ...t, project: p.name })),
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
      <div className={s.heading}>In progress <b>{active.length}</b></div>
      <ul className={s.active}>
        {active.slice(0, MAX_ACTIVE).map(t => {
          const late = isOverdue(t, now)
          const pct = t.progress_pct ?? (t.subtask_count
            ? Math.round(t.subtasks.filter(x => x.status === 'done').length / t.subtask_count * 100)
            : null)
          return (
            <li key={t.id}>
              <span className={s.title} title={t.title}>{t.title}</span>
              <span className={s.project}>{t.project}</span>
              {/* No measure is not 0%: an empty track would say the second. */}
              {pct == null ? <span /> : (
                <span className={s.meter} aria-label={`${pct}%`}>
                  <span style={{ width: `${pct}%` }} />
                </span>
              )}
              <span className={late ? `${s.due} ${s.late}` : s.due}>
                {t.due_date ? formatDate(t.due_date) : '—'}
              </span>
            </li>
          )
        })}
        {active.length > MAX_ACTIVE && (
          <li className={s.more}>+{active.length - MAX_ACTIVE} more below</li>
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
  const moving = projects.some(p => (p.tasks || []).some(t => t.status === 'in_progress'))
  if (!moving) return null
  return (
    <section className={s.now} aria-label="Current state">
      <ActiveWork projects={projects} />
    </section>
  )
}
