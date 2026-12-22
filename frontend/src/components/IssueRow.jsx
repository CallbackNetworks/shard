import { useState, memo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link2, Pencil, Trash2, ChevronDown, ChevronRight, Plus, RefreshCw, FileText, MessageSquare, GitBranch, Repeat2, Paperclip, Activity, Pin, ExternalLink, GitPullRequestArrow, Boxes } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { regenerateToken, createExternalIssue } from '../api/client'
import { qk } from '../api/queryKeys'
import { PRIORITY } from '../constants/theme'
import { isOverdue } from '../utils/overdue'
import { StatusIcon, LabelChip, PrBadge, TypeBadge } from './TaskIcons'
import TaskEditForm from './TaskEditForm'
import CommentsPanel from './CommentsPanel'
import Button from './shared/Button'
import DependenciesPanel from './DependenciesPanel'
import MembershipPanel from './MembershipPanel'
import RecurrencePanel from './RecurrencePanel'
import AttachmentsPanel from './AttachmentsPanel'
import BuildHistoryPanel from './BuildHistoryPanel'
import WebhookPanel from './WebhookPanel'
import MarkdownPreview from './MarkdownPreview'
import TimeTracker from './TimeTracker'
import s from './IssueRow.module.css'

/**
 * The due date, editable where it is shown. It used to be read-only text, so
 * setting one meant hovering the row, opening the 12-control edit form, saving
 * and closing: four steps for one field the row already had a column for.
 */
function DueDateCell({ task, active, onUpdate }) {
  const { t, i18n } = useTranslation()
  const [editing, setEditing] = useState(false)
  const iso = task.due_date ? task.due_date.split('T')[0] : ''

  const commit = (next) => {
    setEditing(false)
    if (next === iso) return
    onUpdate(task.id, { due_date: next ? new Date(next).toISOString() : null })
  }

  if (editing) {
    return (
      <input
        type="date"
        className={s.date}
        defaultValue={iso}
        autoFocus
        onChange={e => commit(e.target.value)}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(false) } }}
      />
    )
  }
  // Nothing set and nothing to reveal: keep the row quiet until it is asked about.
  if (!iso && !active) return <span className={s.cell} />
  return (
    <button
      type="button"
      className={`${s.cell} ${s.due} ${iso ? '' : s.empty}`}
      onClick={() => setEditing(true)}
      title={t('taskEdit.setDueDate')}
    >
      {iso
        ? new Date(task.due_date).toLocaleDateString(i18n?.language, { month: 'short', day: 'numeric' })
        : t('issue.addDate')}
    </button>
  )
}

const DAY_MS = 864e5

export default memo(function IssueRow({
  task, projectId, onUpdate, onDelete,
  showProject, projectName, onCreateSubtask,
  allTasks = [], projectLabels = [], depth = 0, focusId = null, onHover,
}) {
  const [hovered, setHovered] = useState(false)
  const [editing, setEditing] = useState(false)
  // Open to begin with: the pieces of a job are work too (ADR-0094), and a deep link
  // can name one of them (ADR-0147), which has to be in the document to be found.
  const [expanded, setExpanded] = useState(true)
  const [showDescription, setShowDescription] = useState(false)
  const [showSubtaskForm, setShowSubtaskForm] = useState(false)
  const [subtaskTitle, setSubtaskTitle] = useState('')
  const [showComments, setShowComments] = useState(false)
  const [showDeps, setShowDeps] = useState(false)
  const [showMembership, setShowMembership] = useState(false)
  const [showRecurrence, setShowRecurrence] = useState(false)
  const [showAttachments, setShowAttachments] = useState(false)
  const [showBuildHistory, setShowBuildHistory] = useState(false)
  const [showWebhook, setShowWebhook] = useState(false)

  const { t } = useTranslation()
  const qc = useQueryClient()
  const regenMut = useMutation({
    mutationFn: () => regenerateToken(projectId, task.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.project(projectId) }),
  })
  const createIssueMut = useMutation({
    mutationFn: () => createExternalIssue(projectId, task.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.project(projectId) }),
    onError: (e) => window.alert(e?.response?.data?.detail || 'Could not create external issue'),
  })

  const labels = task.labels || []
  const subtaskCount = task.subtask_count || 0
  const subtasks = allTasks.filter(t => t.parent_id === task.id)
  // A subtask normally arrives nested under its parent, so it needs no attribution.
  // Filtered and searched lists hand it over at the top level instead, and there the row
  // has to say what it is part of (ADR-0094) — that is the case where a project's ten
  // pieces of one job read as ten unrelated jobs.
  const detachedParent = depth === 0 && task.parent_id
    ? allTasks.find(x => x.id === task.parent_id)
    : null

  const handleCreateSubtask = () => {
    if (!subtaskTitle.trim()) return
    onCreateSubtask && onCreateSubtask(task.id, subtaskTitle.trim())
    setSubtaskTitle('')
    setShowSubtaskForm(false)
    setExpanded(true)
  }

  if (editing) {
    return (
      <TaskEditForm
        task={task}
        depth={depth}
        projectId={projectId}
        projectLabels={projectLabels}
        onSave={onUpdate}
        onCancel={() => setEditing(false)}
      />
    )
  }

  const toggle = (setter) => () => setter(v => !v)
  const enter = () => { setHovered(true); onHover?.(task.id) }
  const leave = () => { setHovered(false); onHover?.(null) }
  const late = isOverdue(task) ? Math.max(1, Math.floor((Date.now() - new Date(task.due_date).getTime()) / DAY_MS)) : 0
  const blockers = task.status === 'done' ? [] : (task.blocked_by || []).map(id => allTasks.find(x => x.id === id)?.title).filter(Boolean)
  const tools = [
    task.description && [FileText, t('issue.toggleDescription'), toggle(setShowDescription), showDescription],
    [MessageSquare, t('issue.comments'), toggle(setShowComments), showComments],
    [GitBranch, t('issue.dependencies'), toggle(setShowDeps), showDeps],
    [Boxes, t('membership.title'), toggle(setShowMembership), showMembership],
    [Repeat2, t('issue.recurrence'), toggle(setShowRecurrence), showRecurrence],
    [Paperclip, t('issue.attachments'), toggle(setShowAttachments), showAttachments],
    [Activity, t('issue.buildHistory'), toggle(setShowBuildHistory), showBuildHistory],
    [Link2, t('issue.webhookSetup'), toggle(setShowWebhook), showWebhook],
    !task.external_url && [GitPullRequestArrow, t('issue.createExternal'), () => createIssueMut.mutate(), false],
    [RefreshCw, t('issue.regenerateToken'), () => { if (confirm(t('issue.regenerateToken') + '\n' + t('issue.regenerateConfirm'))) regenMut.mutate() }, false],
    [Pin, task.is_pinned ? t('issue.unpin') : t('issue.pin'), () => onUpdate(task.id, { is_pinned: !task.is_pinned }), task.is_pinned],
    onCreateSubtask && [Plus, t('issue.addSubtask'), () => { setShowSubtaskForm(v => !v); setExpanded(true) }, showSubtaskForm],
    [Pencil, t('edit'), () => setEditing(true), false],
  ].filter(Boolean)

  return (
    <div style={{ '--depth': depth }}>
      {/* Focus reveals the same tools hovering does: the row used to show them to a
          pointer only, so none of them could be reached from the keyboard. */}
      <div
        data-focus-id={task.id}
        className={`${s.row}${task.priority === 'high' ? ` ${s.high}` : ''}${task.status === 'done' ? ` ${s.done}` : ''}`}
        tabIndex={0}
        onMouseEnter={enter}
        onMouseLeave={leave}
        onFocus={enter}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) leave() }}
      >
        {(subtaskCount > 0 || subtasks.length > 0) && (
          <button type="button" className={s.fold} aria-expanded={expanded} aria-label={t('issue.toggleSubtasks')} onClick={toggle(setExpanded)}>
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        )}
        <span className={s.mark}><StatusIcon status={task.status} /></span>
        <button type="button" className={s.title} title={task.title} onClick={() => setEditing(true)}>{task.title}</button>

        <span className={s.note}>
          {blockers.length > 0 && <span className={s.stretch}>{t('issue.waitingOn', { title: blockers.join(', ') })}</span>}
          {detachedParent && <span className={s.stretch}>{t('issue.partOf', { title: detachedParent.title })}</span>}
          {task.is_pinned && <span>{t('issue.pinned')}</span>}
          <TypeBadge type={task.type} />
          {labels.slice(0, 3).map(lb => <LabelChip key={lb.id} label={lb} />)}
          {(task.pull_requests || []).slice(0, 2).map(pr => <PrBadge key={pr.id} pr={pr} />)}
          {subtaskCount > 0 && <button type="button" onClick={toggle(setExpanded)}>{t('issue.subtaskCount', { count: subtaskCount })}</button>}
          {(task.project_ids || []).length > 1 && (
            <button type="button" onClick={toggle(setShowMembership)}>{t('membership.badge', { count: task.project_ids.length })}</button>
          )}
          {task.recurrence && (
            <button type="button" onClick={toggle(setShowRecurrence)}>{t('recurrence.repeats', { frequency: task.recurrence.frequency })}</button>
          )}
          {task.progress_pct != null && task.progress_pct >= 0 && <span title={task.agent_notes || undefined}>{task.progress_pct}%</span>}
          {showProject && projectName && <span>{projectName}</span>}
          {task.external_url && (
            <a href={task.external_url} target="_blank" rel="noopener noreferrer" title={`${task.external_provider || ''} #${task.external_id}`}>
              <ExternalLink size={12} />
            </a>
          )}
          {(task.time_spent > 0 || task.time_estimate > 0 || hovered) && <TimeTracker task={task} onUpdate={onUpdate} />}
        </span>

        {task.comment_count > 0
          ? <button type="button" className={s.cell} onClick={toggle(setShowComments)}>{t('issue.commentCount', { count: task.comment_count })}</button>
          : <span className={s.cell} />}
        <span className={s.who} title={task.assigned_agent_name || task.assignee || undefined}>{task.assigned_agent_name || task.assignee || ''}</span>
        <span className={s.prio}>{t((PRIORITY[task.priority] || PRIORITY.medium).labelKey)}</span>
        <DueDateCell task={task} active={hovered} onUpdate={onUpdate} />
        <span className={s.late} title={late ? t('dashboard.reasonOverdue', { count: late }) : undefined}>{late > 0 ? t('scene.days', { count: late }) : ''}</span>

        {hovered && (
          <span className={s.tools}>
            {tools.map(([Icon, label, onClick, on]) => (
              <button key={label} type="button" title={label} aria-label={label} className={on ? s.on : undefined} onClick={onClick}>
                <Icon size={13} />
              </button>
            ))}
            <button type="button" title={t('delete')} aria-label={t('delete')} className={s.danger}
              onClick={() => { if (confirm(t('issue.deleteConfirm', { title: task.title }))) onDelete(task.id) }}>
              <Trash2 size={13} />
            </button>
          </span>
        )}
        {/* The tools need a pointer or a keyboard, so a phone gets the one that leads
            to all the others (ADR-0088). */}
        <button type="button" className={s.touch} onClick={() => setEditing(true)} aria-label={t('edit')}>
          <Pencil size={14} />
        </button>
      </div>

      {showDescription && task.description && (
        <div className={s.panel}><MarkdownPreview content={task.description} /></div>
      )}

      {/* Comments panel */}
      {showComments && (
        <CommentsPanel projectId={projectId} taskId={task.id} depth={depth} />
      )}

      {/* Dependencies panel */}
      {showDeps && (
        <DependenciesPanel projectId={projectId} task={task} allTasks={allTasks} depth={depth} />
      )}

      {/* Cross-project membership panel */}
      {showMembership && (
        <MembershipPanel projectId={projectId} task={task} depth={depth} />
      )}

      {/* Recurrence panel */}
      {showRecurrence && (
        <RecurrencePanel projectId={projectId} task={task} depth={depth} />
      )}

      {/* Attachments panel */}
      {showAttachments && (
        <AttachmentsPanel projectId={projectId} taskId={task.id} depth={depth} />
      )}

      {/* Webhook setup panel: URL and signing key together, because one without the
          other configures nothing (ADR-0060). */}
      {showWebhook && (
        <div className={s.panel}>
          <WebhookPanel taskId={task.id} />
        </div>
      )}

      {/* Build history panel */}
      {showBuildHistory && (
        <div className={s.panel}>
          <BuildHistoryPanel taskId={task.id} />
        </div>
      )}

      {/* Inline subtask creation form */}
      {showSubtaskForm && (
        <div className={s.adding}>
          <input
            autoFocus
            value={subtaskTitle}
            onChange={e => setSubtaskTitle(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleCreateSubtask(); if (e.key === 'Escape') setShowSubtaskForm(false) }}
            placeholder={t('issue.subtaskTitlePlaceholder')}
          />
          <Button onClick={handleCreateSubtask}>{t('add')}</Button>
          <Button variant="cancel" onClick={() => setShowSubtaskForm(false)}>{t('cancel')}</Button>
        </div>
      )}

      {/* Subtasks (expanded) */}
      {expanded && subtasks.map(sub => (
        <IssueRow
          key={sub.id}
          task={sub}
          projectId={projectId}
          onUpdate={onUpdate}
          onDelete={onDelete}
          onCreateSubtask={onCreateSubtask}
          allTasks={allTasks}
          projectLabels={projectLabels}
          depth={depth + 1}
          focusId={focusId}
          onHover={onHover}
        />
      ))}
    </div>
  )
})
