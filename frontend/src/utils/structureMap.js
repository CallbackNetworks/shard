import { isOverdue } from '../utils/overdue'

export function taskRisk(task, now = new Date()) {
  const overdue = isOverdue(task, now)
  if (task.status === 'failed') return 'failed'
  if (overdue) return 'overdue'
  if (task.priority === 'high' || task.is_pinned) return 'priority'
  if (task.status === 'in_progress') return 'active'
  return 'normal'
}
