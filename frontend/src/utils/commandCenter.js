import { DUE_SOON_DAYS, NEXT_UP_REASONS, foldTasks, nextUpReason, tally } from './workUnits'

export { DUE_SOON_DAYS, NEXT_UP_REASONS, nextUpReason }

function toTime(value) {
  if (!value) return null
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : null
}

// Each task once, under the project that holds it (ADR-0175): a task in two active
// projects was counted twice and listed twice, and the server's copy of this rule
// (`/api/v1/next-up`) counts it once. Work in a container below a project comes after
// every project's own, so a project inside another keeps its tasks (ADR-0183).
export function flattenProjectTasks(projects = []) {
  const seen = new Set()
  const take = (project, tasks, nested) => (tasks || [])
    .filter(task => {
      if (task?.id == null) return true
      if (seen.has(task.id)) return false
      seen.add(task.id)
      return true
    })
    .map(task => ({ ...task, nested, projectId: project.id, projectName: project.name, projectStatus: project.status }))
  return [
    ...projects.flatMap(project => take(project, project.tasks, false)),
    ...projects.flatMap(project => take(project, project.nested_tasks, true)),
  ]
}

const REASON_RANK = Object.fromEntries(NEXT_UP_REASONS.map((reason, i) => [reason, i]))
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 }

/**
 * Reason first, then priority. Within "overdue" the most recently late comes first
 * (ADR-0174): sorted oldest-first, the top of the list was work 200 days late —
 * the work least likely to still be wanted — every morning, forever.
 */
function compareNextUp(a, b) {
  const byReason = REASON_RANK[a.reason] - REASON_RANK[b.reason]
  if (byReason) return byReason
  const byPriority = (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
  if (byPriority) return byPriority
  const at = toTime(a.reasonDate ?? a.due_date), bt = toTime(b.reasonDate ?? b.due_date)
  if (a.reason === 'overdue') return (bt ?? 0) - (at ?? 0)
  return (at ?? Number.MAX_SAFE_INTEGER) - (bt ?? Number.MAX_SAFE_INTEGER) || String(a.title || '').localeCompare(String(b.title || ''))
}

/**
 * How many rows each reason may take before the others get a turn (ADR-0174).
 * With 84 overdue tasks the seven visible rows were all overdue and the 9 failed
 * tasks — the work an owner can most often fix that morning — sat at position 85.
 * The quota guarantees every reason that has work is seen; unused slots go back to
 * the queue in rank order, so a day with only overdue work still shows seven.
 */
export const NEXT_UP_QUOTA = { overdue: 3, failed: 2, dueSoon: 2, inProgress: 1, high: 1 }

export function pickNextUp(ranked = [], size = 7) {
  if (!Number.isFinite(size)) return ranked
  const picked = new Set()
  const taken = Object.fromEntries(NEXT_UP_REASONS.map(r => [r, 0]))
  for (const task of ranked) {
    if (picked.size >= size) break
    if (taken[task.reason] < (NEXT_UP_QUOTA[task.reason] ?? 0)) {
      picked.add(task)
      taken[task.reason] += 1
    }
  }
  for (const task of ranked) {
    if (picked.size >= size) break
    picked.add(task)
  }
  return ranked.filter(task => picked.has(task))
}

/**
 * Which units each `?only=` lists, and so what each count on the Overview counts
 * (ADR-0147, ADR-0173): a number links to the list made by its own predicate.
 */
export const SLICES = {
  next_up: u => u.reason != null,
  overdue: u => u.reason === 'overdue',
  failed: u => u.reason === 'failed',
  due_week: u => u.dueSoon,
  in_progress: u => u.inProgress,
  nobody: u => u.nobody,
  open: u => u.open,
  month_old: u => u.monthOld,
  all: () => true,
}
/** Only on the row while chosen: a number on another page opened them (ADR-0184). */
export const ARRIVED = ['open', 'month_old']

/**
 * Every number the Overview shows, computed once from the same units of work
 * (ADR-0173, ADR-0183).
 *
 * Callers pass the projects whose work is live (active ones): the tasks list the
 * numbers link to lists active projects, and a count over a wider set than its own list
 * is a number the list cannot confirm.
 */
export function deriveCommandCenter(projects = [], now = new Date()) {
  const units = foldTasks(flattenProjectTasks(projects), now)
  const { late, failed } = tally(units)
  return {
    units,
    metrics: {
      open: units.filter(u => u.open).length,
      overdue: late,
      failed,
      dueSoon: units.filter(SLICES.due_week).length,
      inProgress: units.filter(SLICES.in_progress).length,
    },
    nextUp: units.filter(u => u.reason).sort(compareNextUp),
  }
}
