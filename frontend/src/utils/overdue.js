/**
 * What "overdue" means, once (ADR-0089).
 *
 * There were three answers. The backend has always used
 * `due_date < now AND status NOT IN (done, failed)` — consistently, at all six
 * of its call sites. The frontend counters used `status !== 'done'`, so a failed
 * task counted as overdue; on the seed database that made the dashboard say 91
 * while the analytics page, reading the same tasks, said 81. And the "Overdue"
 * *filter* in `taskFilters.js` checked no status at all, so it listed finished
 * work whose due date had passed.
 *
 * The backend's rule is the one kept: a failed task is not late, it is failed —
 * a different problem, with a different fix, already counted under "failed".
 */

const NOT_OVERDUE_STATUSES = new Set(['done', 'failed'])

export function isOverdue(task, now = new Date()) {
  if (!task?.due_date) return false
  if (NOT_OVERDUE_STATUSES.has(task.status)) return false
  return new Date(task.due_date) < now
}

export function countOverdue(tasks = [], now = new Date()) {
  return tasks.reduce((n, task) => (isOverdue(task, now) ? n + 1 : n), 0)
}

/**
 * Due within the next `days` and still open — "due soon", the other side of the
 * same line. Both edges are part of the rule: with only the upper one, everything
 * already overdue also counted as "due soon", and the Overview's "Due Soon 84"
 * was the overdue list a second time while nothing actually due that week
 * existed (ADR-0173). A task is overdue *or* due soon, never both.
 */
export function isDueWithin(task, days, now = new Date()) {
  if (!task?.due_date) return false
  if (NOT_OVERDUE_STATUSES.has(task.status)) return false
  const due = new Date(task.due_date)
  if (Number.isNaN(due.getTime()) || due < now) return false
  const limit = new Date(now)
  limit.setDate(limit.getDate() + days)
  return due <= limit
}

/** Due on the reader's own calendar day and still open, whatever the hour. */
export function isDueOn(task, day = new Date()) {
  if (!task?.due_date) return false
  if (NOT_OVERDUE_STATUSES.has(task.status)) return false
  return new Date(task.due_date).toDateString() === day.toDateString()
}

const DAY_MS = 864e5
const dayOf = when => new Date(when).setHours(0, 0, 0, 0)

/**
 * Days on the calendar from `now` to `date`: 0 today, negative once it has passed.
 *
 * Elapsed time rounds the wrong way next to a date: a task due in four days less an
 * hour read "due in 3 days" beside a date four days off, and one due yesterday evening
 * read as late for a day only from this evening (ADR-0193). Every surface that says a
 * number of days beside a date counts with this.
 */
export function calendarDays(date, now = Date.now()) {
  return Math.round((dayOf(date) - dayOf(now)) / DAY_MS)
}

/** How many days late an overdue task is, never less than one; 0 when it is not late. */
export function daysLate(task, now = Date.now()) {
  return isOverdue(task, new Date(now)) ? Math.max(1, -calendarDays(task.due_date, now)) : 0
}
