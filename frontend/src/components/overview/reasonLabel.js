import { calendarDays } from '../../utils/overdue'

/** Why a task is on the Overview, in words: the reason and, where it has one, how far. */
export function reasonLabel(task, t, now = Date.now()) {
  // The date the reason is read off: a subtask's when that is the late one (ADR-0183).
  const date = task.reasonDate ?? task.due_date
  // Days on the calendar, not elapsed time: the row shows the date beside these words.
  const days = date ? calendarDays(date, now) : 0
  switch (task.reason) {
    case 'overdue':
      return t('dashboard.reasonOverdue', { count: Math.max(1, -days) })
    case 'dueSoon':
      return days <= 0 ? t('dashboard.reasonDueToday') : t('dashboard.reasonDueIn', { count: days })
    case 'failed':
      return t('failed')
    case 'inProgress':
      return t('inProgress')
    case 'high':
      return t('dashboard.reasonHigh')
    default:
      return ''
  }
}

/** Orange is late and rose is failed; every other reason is said in plain ink. */
export const reasonTone = reason => (reason === 'overdue' ? 'late' : reason === 'failed' ? 'failed' : 'plain')
