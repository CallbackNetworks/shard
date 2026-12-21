// Re-exported, not redefined (ADR-0089). This file already had CLOSED_STATUSES
// = {done, failed} for its own lane logic while its own overdue check excluded
// only `done`, so the dashboard hero's "N overdue" and the analytics page
// disagreed by exactly the failed-and-past-due tasks.
import { isOverdue, isDueWithin } from './overdue'

export { isOverdue }

const CLOSED_STATUSES = new Set(['done', 'failed'])

/** "This week" on the Overview: the window `dueSoon` counts and `?only=due_week` lists. */
export const DUE_SOON_DAYS = 7

function toTime(value) {
  if (!value) return null
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : null
}

function taskSortValue(task) {
  const priorityRank = { high: 0, medium: 1, low: 2 }
  const due = toTime(task.due_date)
  return [
    priorityRank[task.priority] ?? 1,
    due ?? Number.MAX_SAFE_INTEGER,
    String(task.title || ''),
  ]
}

function compareTasks(a, b) {
  const av = taskSortValue(a)
  const bv = taskSortValue(b)
  for (let i = 0; i < av.length; i += 1) {
    if (av[i] < bv[i]) return -1
    if (av[i] > bv[i]) return 1
  }
  return 0
}

// Each task once, under the first project that holds it (ADR-0175): a task in two
// active projects was counted twice and listed twice, and the server's copy of this
// rule (`/api/v1/next-up`) counts it once.
export function flattenProjectTasks(projects = []) {
  const seen = new Set()
  return projects.flatMap(project =>
    (project.tasks || [])
      .filter(task => {
        if (task?.id == null) return true
        if (seen.has(task.id)) return false
        seen.add(task.id)
        return true
      })
      .map(task => ({
        ...task,
        projectId: project.id,
        projectName: project.name,
        projectStatus: project.status,
      }))
  )
}

export function isDoneToday(task, now = new Date()) {
  if (task?.status !== 'done') return false
  const completed = toTime(task.completed_at) ?? toTime(task.updated_at)
  if (!completed) return false
  return new Date(completed).toDateString() === now.toDateString()
}

/**
 * Why an open task is on the "Next up" list — exactly one reason, or null when it
 * has none (ADR-0173).
 *
 * The four lanes this replaced overlapped: "Critical" was overdue ∪ failed ∪ any
 * open high-priority task, which on real data was 106 of 124 open tasks, and an
 * in-progress high-priority task sat in both Critical and In Motion. A list that
 * holds almost everything ranks nothing. Here the reasons are checked in order
 * and the first one wins, so each task appears once, under the most pressing
 * thing true of it, and the order of this list *is* the ranking.
 */
export const NEXT_UP_REASONS = ['overdue', 'failed', 'dueSoon', 'inProgress', 'high']

export function nextUpReason(task, now = new Date()) {
  if (!task || task.status === 'done') return null
  if (isOverdue(task, now)) return 'overdue'
  if (task.status === 'failed') return 'failed'
  if (isDueWithin(task, DUE_SOON_DAYS, now)) return 'dueSoon'
  if (task.status === 'in_progress') return 'inProgress'
  if (task.priority === 'high') return 'high'
  return null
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
  if (a.reason === 'overdue') {
    const byPriority = (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
    if (byPriority) return byPriority
    return (toTime(b.due_date) ?? 0) - (toTime(a.due_date) ?? 0)
  }
  return compareTasks(a, b)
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
 * Every number the Overview shows, computed once from the same task set (ADR-0173).
 *
 * Before this, "what got done today" had three answers on one screen — a stat card
 * that string-matched "done" in the last 50 activity rows, a lane that fell back to
 * the last eight done tasks of any date under a "Done today" heading, and a link
 * that listed every done task ever — and none of them was right. Each count here
 * has a matching `?only=` slice in `OverviewViews.TASK_SLICES` that applies the
 * same predicate, so clicking a number lists exactly the tasks it counted.
 *
 * Callers pass the projects whose work is live (active ones): the tasks tab the
 * numbers link to lists active projects, and a count over a wider set than its
 * own list is a number the list cannot confirm.
 */
export function deriveCommandCenter(projects = [], activities = [], goals = [], decisions = [], now = new Date()) {
  const tasks = flattenProjectTasks(projects)
  const openTasks = tasks.filter(task => !CLOSED_STATUSES.has(task.status))
  const doneToday = tasks
    .filter(task => isDoneToday(task, now))
    .sort((a, b) => (toTime(b.completed_at) ?? toTime(b.updated_at) ?? 0) - (toTime(a.completed_at) ?? toTime(a.updated_at) ?? 0))

  const counts = Object.fromEntries(NEXT_UP_REASONS.map(reason => [reason, 0]))
  const ranked = []
  for (const task of tasks) {
    const reason = nextUpReason(task, now)
    if (!reason) continue
    counts[reason] += 1
    ranked.push({ ...task, reason })
  }
  ranked.sort(compareNextUp)

  // Counted independently of the ranking: an in-progress task that is also overdue
  // is listed once (as overdue) but is still one of the tasks in progress.
  const inProgress = openTasks.filter(task => task.status === 'in_progress').length
  const dueSoon = tasks.filter(task => isDueWithin(task, DUE_SOON_DAYS, now)).length
  const overdue = tasks.filter(task => isOverdue(task, now)).length
  const failed = tasks.filter(task => task.status === 'failed').length

  const pendingDecisions = decisions.filter(decision => decision.decision_status === 'proposed')
  const activeGoals = goals.filter(goal => !goal.status || ['active', 'in_progress', 'open'].includes(goal.status))

  return {
    metrics: {
      open: openTasks.length,
      overdue,
      failed,
      dueSoon,
      inProgress,
      doneToday: doneToday.length,
    },
    nextUp: ranked,
    doneToday,
    briefing: {
      recentActivity: activities.slice(0, 5),
      activeGoals: activeGoals.slice(0, 3),
      pendingDecisions: pendingDecisions.slice(0, 3),
    },
  }
}
