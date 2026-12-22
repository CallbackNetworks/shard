const DAY_MS = 24 * 60 * 60 * 1000

/** Why a task is on the Overview, in words: the reason and, where it has one, how far. */
export function reasonLabel(task, t, now = Date.now()) {
  const due = task.due_date ? new Date(task.due_date).getTime() : null
  switch (task.reason) {
    case 'overdue':
      return t('dashboard.reasonOverdue', { count: Math.max(1, Math.floor((now - due) / DAY_MS)) })
    case 'dueSoon': {
      const days = Math.floor((due - now) / DAY_MS)
      return days <= 0 ? t('dashboard.reasonDueToday') : t('dashboard.reasonDueIn', { count: days })
    }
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
