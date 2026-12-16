import { useState } from 'react'
import { Bar, Label, urgencyScore, urgencyColor } from '../OverviewViews'
import { STATUS_COLOR } from '../../constants/theme'
import useScrollReveal from './useScrollReveal'
import GuestNotes from './GuestNotes'
import { relativeTime, formatMinutes, formatDate } from './utils'
import { isOverdue as isTaskOverdue, countOverdue } from '../../utils/overdue'
import { useShareT } from './shareLang'

const STATUS_COLOR_MAP = STATUS_COLOR
// A status the page has no word for is printed as the data says it.
function statusLabel(status, t) {
  switch (status) {
    case 'done': return t('share.project.statusDone')
    case 'in_progress': return t('share.project.statusActive')
    case 'failed': return t('share.project.statusFailed')
    case 'todo': return t('share.project.statusTodo')
    default: return status
  }
}

function priorityLabel(priority, t) {
  switch (priority) {
    case 'high': return t('share.project.priorityHigh')
    case 'medium': return t('share.project.priorityMedium')
    case 'low': return t('share.project.priorityLow')
    default: return (priority || '').toUpperCase()
  }
}
const PRI_COLOR = { high: 'var(--kt-hit, #f5f6f7)', medium: '#f0b429', low: 'rgba(var(--kt-ink-rgb), 0.35)' }

function hasDetails(task) {
  return task.description || task.progress_pct != null || task.start_date ||
    task.time_estimate || task.time_spent ||
    (task.subtasks && task.subtasks.length > 0) ||
    (task.blocked_by && task.blocked_by.length > 0) ||
    (task.blocking && task.blocking.length > 0)
}

function TaskRow({ task, index, bp, share }) {
  const { t, lang } = useShareT()
  const [open, setOpen] = useState(false)
  const sc = STATUS_COLOR_MAP[task.status] || 'rgba(var(--kt-ink-rgb), 0.28)'
  const isOverdue = isTaskOverdue(task)
  const isMobile = bp === 'mobile'
  const expandable = hasDetails(task) || share.enabled

  return (
    <div>
      <div
        onClick={expandable ? () => setOpen(v => !v) : undefined}
        className={[
          'kt-share-task-row',
          isMobile ? 'is-mobile' : '',
          index % 2 === 0 ? 'is-alt' : '',
          expandable ? 'is-expandable' : '',
        ].filter(Boolean).join(' ')}
        style={{ '--task-color': sc }}
      >
        <div className="kt-share-task-main">
          {expandable && (
            <span className="kt-share-task-chevron">
              {open ? '▾' : '▸'}
            </span>
          )}
          <span className="kt-share-task-dot" />
          <span className={task.status === 'done' ? 'kt-share-task-title is-done' : 'kt-share-task-title'} data-ask={`task:${task.title}`}>
            {task.title}
          </span>
        </div>
        <div className="kt-share-task-meta">
          {isOverdue && <Label color={STATUS_COLOR.failed}>{t('share.project.overdueTag')}</Label>}
          {task.labels?.map((l, i) => (
            <span key={i} className="kt-share-label" style={{ '--label-color': l.color }}>
              {l.name}
            </span>
          ))}
          {task.subtask_count > 0 && (
            <span>
              {t('share.project.subCount', { count: task.subtask_count })}
            </span>
          )}
          {task.comment_count > 0 && (
            <span>
              {t('share.project.commentCount', { count: task.comment_count })}
            </span>
          )}
          <span style={{ color: PRI_COLOR[task.priority] || 'rgba(var(--kt-ink-rgb), 0.28)' }}>
            {priorityLabel(task.priority, t)}
          </span>
          {task.due_date && (
            <span className={isOverdue ? 'is-overdue' : ''}>
              {relativeTime(task.due_date, t)}
            </span>
          )}
          <span className="kt-share-task-status" style={{ color: sc }}>
            {statusLabel(task.status, t)}
          </span>
        </div>
      </div>

      {/* Expanded detail panel */}
      {open && (
        <div className="kt-share-task-detail" style={{ '--task-color': sc }}>
          {task.description && (
            <div className="kt-share-task-description">
              {task.description.length > 200 ? task.description.slice(0, 200) + '...' : task.description}
            </div>
          )}

          {/* Metadata row */}
          <div className="kt-share-task-detail-grid">
            {task.start_date && (
              <span>{t('share.project.start')} <b>{formatDate(task.start_date, lang)}</b></span>
            )}
            {task.due_date && (
              <span>{t('share.project.due')} <b className={isOverdue ? 'is-overdue' : ''}>{formatDate(task.due_date, lang)}</b></span>
            )}
            {task.progress_pct != null && (
              <span className="kt-share-task-progress">
                <span>
                  <Bar pct={task.progress_pct} color={sc} height={3} bg="rgba(var(--kt-ink-rgb), 0.06)" />
                </span>
                <b>{task.progress_pct}%</b>
              </span>
            )}
            {(task.time_estimate || task.time_spent) && (
              <span>
                {t('share.project.time')} <b>{formatMinutes(task.time_spent || 0)}</b>
                {task.time_estimate && <span> / {t('share.project.estimate', { time: formatMinutes(task.time_estimate) })}</span>}
              </span>
            )}
          </div>

          {/* Subtask list */}
          {task.subtasks && task.subtasks.length > 0 && (
            <div className="kt-share-subtasks">
              <div className="kt-share-mini-label">
                {t('share.project.subtasks', { count: task.subtasks.length })}
              </div>
              {task.subtasks.map(s => {
                const sColor = STATUS_COLOR_MAP[s.status] || 'rgba(var(--kt-ink-rgb), 0.28)'
                return (
                  <div key={s.id} className="kt-share-subtask" style={{ '--task-color': sColor }}>
                    <span />
                    <b className={s.status === 'done' ? 'is-done' : ''}>
                      {s.title}
                    </b>
                    <em>
                      {statusLabel(s.status, t)}
                    </em>
                  </div>
                )
              })}
            </div>
          )}

          {/* Dependencies */}
          {(task.blocked_by?.length > 0 || task.blocking?.length > 0) && (
            <div className="kt-share-dependencies">
              {task.blocked_by?.length > 0 && (
                <span>
                  {t('share.project.blockedBy', { list: task.blocked_by.map(d => d.title || d.id).join(', ') })}
                </span>
              )}
              {task.blocking?.length > 0 && (
                <span className="is-info">
                  {t('share.project.blocking', { list: task.blocking.map(d => d.title || d.id).join(', ') })}
                </span>
              )}
            </div>
          )}

          {/* Guest notes */}
          {share.enabled && (
            <div className="kt-share-task-notes">
              <div className="kt-share-mini-label">
                {t('share.project.notes', { count: (task.comments || []).length })}
              </div>
              <GuestNotes
                token={share.token}
                projectId={share.projectId}
                taskId={task.id}
                notes={task.comments}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function ShareProjectCard({ project, index: _index, bp, token, guestNotesEnabled, defaultOpen = false }) {
  const { t, lang } = useShareT()
  const [expanded, setExpanded] = useState(false)
  // Pinned open by a click. Hovering only previews the same body (CSS), so a phone or a
  // keyboard, which cannot hover, still reaches everything through the button.
  const [open, setOpen] = useState(defaultOpen)
  const [ref, visible] = useScrollReveal(0.1)
  const u = urgencyScore(project)
  const color = urgencyColor(u)
  // From the counts, not the server's one-decimal figure: rounding that again turned
  // 92.48 into 93 here while the map beside it, rounding once, said 92.
  const pct = project.total_tasks ? Math.round((project.done_tasks / project.total_tasks) * 100) : Math.round(project.progress || 0)
  const tasks = project.tasks || []
  const done = tasks.filter(x => x.status === 'done').length
  const active = tasks.filter(x => x.status === 'in_progress').length
  const failed = tasks.filter(x => x.status === 'failed').length
  const overdue = countOverdue(tasks)
  const total = project.total_tasks || 0
  const visibleTasks = expanded ? tasks : tasks.slice(0, 5)
  const hasMore = tasks.length > 5
  const isMobile = bp === 'mobile'
  const hasBody = tasks.length > 0 || !!guestNotesEnabled

  return (
    <div
      ref={ref}
      className={['kt-share-project', visible && 'is-visible', open && 'is-open'].filter(Boolean).join(' ')}
      data-ask={`project:${project.name}`}
      style={{ '--share-accent': color }}
    >
      <div className={isMobile ? 'kt-share-project-head is-mobile' : 'kt-share-project-head'}>
        <div className="kt-share-project-topline">
          <div className="kt-share-project-title-row">
            <span className="kt-share-project-name">
              {project.name}
            </span>
            {overdue > 0 && <Label color={STATUS_COLOR.failed}>{t('share.project.overdueCount', { count: overdue })}</Label>}
            {project.active_cycle && (
              <Label color={STATUS_COLOR.in_progress}>
                {project.active_cycle.name} {Math.round(project.active_cycle.progress)}%
                {project.active_cycle.start_date && project.active_cycle.end_date && (
                  <span className="kt-share-cycle-date">
                    {formatDate(project.active_cycle.start_date, lang)} - {formatDate(project.active_cycle.end_date, lang)}
                  </span>
                )}
              </Label>
            )}
          </div>
          {/* A project with no tasks is not 0% done — there is nothing to be done yet — so
              it says that instead of printing a figure that reads as "no progress". */}
          {total > 0 ? (
            <div className="kt-share-project-score">
              <span>
                {pct}<b>%</b>
              </span>
              <em>{project.done_tasks}/{total}</em>
            </div>
          ) : (
            <div className="kt-share-project-score is-empty"><em>{t('share.project.noTasks')}</em></div>
          )}
        </div>

        {project.description && (
          <div className="kt-share-project-description">
            {project.description.length > 150
              ? project.description.slice(0, 150) + '...'
              : project.description}
          </div>
        )}

        {total > 0 && <Bar pct={pct} color={color} height={5} />}

        {(total > 0 || hasBody) && <div className="kt-share-project-counts">
          {total > 0 && [
            [STATUS_COLOR.done, done, 'done', t('share.project.countDone')],
            [STATUS_COLOR.in_progress, active, 'active', t('share.project.countActive')],
            [STATUS_COLOR.failed, failed, 'failed', t('share.project.countFailed')],
          ].map(([c, n, k, l]) => (
            <span key={k} style={{ color: n > 0 ? c : 'rgba(var(--kt-ink-rgb), 0.18)' }}>
              {n} <b>{l}</b>
            </span>
          ))}
          {hasBody && (
            <button
              type="button"
              className="kt-share-project-toggle"
              aria-expanded={open}
              onClick={() => setOpen(o => !o)}
            >
              {t('share.project.taskCount', { count: tasks.length })}
              <i aria-hidden="true">{open ? '−' : '+'}</i>
            </button>
          )}
        </div>}

        {project.labels?.length > 0 && (
          <div className="kt-share-project-labels">
            {project.labels.map((l, i) => (
              <span key={i} className="kt-share-label" style={{ '--label-color': l.color }}>
                {l.name}
              </span>
            ))}
          </div>
        )}

        {project.repo_url && (
          <div className="kt-share-repo">
            <a
              href={project.repo_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {project.repo_url.replace(/^https?:\/\//, '')}
            </a>
          </div>
        )}
      </div>

      {hasBody && (
        <div className="kt-share-project-body">
        {visibleTasks.map((task, i) => (
          <TaskRow
            key={task.id}
            task={task}
            index={i}
            bp={bp}
            share={{ token, projectId: project.id, enabled: !!guestNotesEnabled }}
          />
        ))}

        {hasMore && (
          <button onClick={() => setExpanded(!expanded)} className="kt-share-show-more">
            {expanded ? t('share.project.showLess') : t('share.project.showAll', { count: tasks.length })}
          </button>
        )}

        {guestNotesEnabled && (
          <div className="kt-share-project-notes">
            <div className="kt-share-mini-label">
              {t('share.project.projectNotes', { count: (project.notes || []).length })}
            </div>
            <GuestNotes token={token} projectId={project.id} notes={project.notes} />
          </div>
        )}
        </div>
      )}
    </div>
  )
}
