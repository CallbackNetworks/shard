import { isDueWithin, isOverdue } from './overdue'

// One unit of work is a task and everything under it (ADR-0183).
//
// A project's size has always been its top-level tasks (ADR-0068), while its late and
// failed counts went over every row, so a project of eight could be twelve late. Here a
// top-level task stands for its subtasks: while it is open it is as pressing as the most
// pressing thing in it, itself included. A late subtask is not lost, it is counted on its
// parent, and one unit is late or failed and never both.
//
// The server has the same rule in `backend/app/services/work_units.py`. The two are held
// together by mirrored case tables; changing one means changing both.

/** "This week": the window the due-this-week count and its list both use. */
export const DUE_SOON_DAYS = 7
/** How long an open task may sit before it is one that needs a decision (ADR-0184). */
export const OLD_DAYS = 30
export const NEXT_UP_REASONS = ['overdue', 'failed', 'dueSoon', 'inProgress', 'high']
const RANK = Object.fromEntries(NEXT_UP_REASONS.map((reason, i) => [reason, i]))

/** All of a project's work: what it holds, and what the containers under it hold. */
export const workOf = project => [...(project.tasks || []), ...(project.nested_tasks || [])]

export const isOpen = task => task.status !== 'done' && task.status !== 'failed'

/**
 * Why one row needs somebody: exactly one reason, or null when it has none (ADR-0173).
 * The reasons are checked in order and the first one wins, so the order of
 * `NEXT_UP_REASONS` is the ranking.
 */
export function nextUpReason(task, now = new Date()) {
  if (!task || task.status === 'done') return null
  if (isOverdue(task, now)) return 'overdue'
  if (task.status === 'failed') return 'failed'
  if (isDueWithin(task, DUE_SOON_DAYS, now)) return 'dueSoon'
  if (task.status === 'in_progress') return 'inProgress'
  if (task.priority === 'high') return 'high'
  return null
}

// SQLite answers without a zone, and a browser takes that for local time: hours off, which
// at the edge of a month is one task more or less than the server counted.
const momentOf = iso => Date.parse(iso && !/(Z|[+-]\d\d:?\d\d)$/i.test(iso) ? `${iso}Z` : iso)

function unit(task, subs, now) {
  const open = isOpen(task)
  // A closed task answers for itself alone: nothing under finished work is pressing.
  const family = open ? [task, ...subs] : [task]
  const reasons = family.map(row => nextUpReason(row, now))
  const reason = reasons.filter(Boolean).sort((a, b) => RANK[a] - RANK[b])[0] || null
  let reasonDate = null
  if (reason === 'overdue' || reason === 'dueSoon') {
    const dates = family.filter((_, i) => reasons[i] === reason).map(row => row.due_date)
    // Its own date when that one says so, or the earliest among its subtasks.
    reasonDate = reasons[0] === reason ? task.due_date : dates.sort((a, b) => Date.parse(a) - Date.parse(b))[0]
  }
  const attended = row => !!(row.assignee || row.assigned_agent_name)
  return {
    ...task,
    reason,
    reasonDate,
    open,
    dueSoon: reason !== 'overdue' && family.some(row => isDueWithin(row, DUE_SOON_DAYS, now)),
    inProgress: open && family.some(row => row.status === 'in_progress'),
    nobody: open && !family.some(attended),
    // Its own age, not its subtasks': the count that links here goes by the same.
    monthOld: open && now - momentOf(task.created_at) > OLD_DAYS * 864e5,
    subtasks: {
      total: subs.length,
      open: subs.filter(isOpen).length,
      late: open ? subs.filter(row => isOverdue(row, now)).length : 0,
      failed: subs.filter(row => row.status === 'failed').length,
    },
  }
}

/**
 * Tasks as units, in the order their top-level tasks came. A subtask whose parent is not
 * among them stands for itself: narrowing a list must not hide work (ADR-0094).
 */
export function foldTasks(tasks = [], now = new Date()) {
  const up = new Map(tasks.map(task => [task.id, task.parent_id]))
  const rootOf = id => {
    const seen = new Set([id])
    let at = id
    while (up.has(up.get(at)) && !seen.has(up.get(at))) { at = up.get(at); seen.add(at) }
    return at
  }
  const subs = new Map(), tops = []
  for (const task of tasks) {
    const root = rootOf(task.id)
    if (root === task.id) tops.push(task)
    else subs.set(root, [...(subs.get(root) || []), task])
  }
  return tops.map(task => unit(task, subs.get(task.id) || [], now))
}

/** How many units of these tasks are late, and how many failed. */
export function tally(units) {
  return {
    late: units.filter(u => u.reason === 'overdue').length,
    failed: units.filter(u => u.reason === 'failed').length,
  }
}
