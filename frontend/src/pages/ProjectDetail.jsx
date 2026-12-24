import { useState, useEffect, useCallback, useDeferredValue } from 'react'
import { qk } from '../api/queryKeys'
import { useParams, useNavigate, useSearchParams } from 'react-router'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation, Trans } from 'react-i18next'
import {
  getProject, createTask, updateTask, deleteTask, updateProject, deleteProject,
  reorderTasks,
  exportTasks,
} from '../api/client'
import IssueRow from '../components/IssueRow'
import OverflowMenu from '../components/shared/OverflowMenu'
import ProjectScene from '../components/project/ProjectScene'
import LabelManager from '../components/project/LabelManager'
import TaskFiltersPanel from '../components/project/TaskFiltersPanel'
import BulkToolbar from '../components/project/BulkToolbar'
import NodeShareFacet from '../components/NodeShareFacet'
import WebhookPanel from '../components/WebhookPanel'
import BuildHistoryPanel from '../components/BuildHistoryPanel'
import ChildContainersPanel from '../components/ChildContainersPanel'
import NodeRelationsPanel from '../components/NodeRelationsPanel'
import useFocusRow from '../hooks/useFocusRow'
import GanttChart from '../components/GanttChart'
import BoardView from '../components/BoardView'
import CalendarView from '../components/CalendarView'
import TableView from '../components/TableView'
import TaskCreateForm from '../components/TaskCreateForm'
import CyclePanel from '../components/CyclePanel'
import AgentInstructionsPanel from '../components/project/AgentInstructionsPanel'
import ImportPanel from '../components/project/ImportPanel'
import { STATUS_MAP } from '../constants/theme'
import useBulkSelection from '../hooks/useBulkSelection'
import { getUiPrefs } from '../utils/uiPrefs'
import { touchProject } from '../utils/recentProjects'
import { filterTasks } from '../utils/taskFilters'
import s from './ProjectDetail.module.css'

const GROUP_ORDER = ['failed', 'in_progress', 'todo', 'done']

export default function ProjectDetail() {
  const { t } = useTranslation()
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const uiPrefs = getUiPrefs()

  // Which view you are on and what you have filtered to is where you are, not
  // private component state: it belongs in the URL so it survives a reload,
  // comes back with Back, and can be handed to someone else. uiPrefs.defaultView
  // is the fallback when the URL says nothing — a default, not the truth.
  const [searchParams, setSearchParams] = useSearchParams()
  const param = (key, fallback = 'all') => searchParams.get(key) || fallback

  const tab = param('tab', uiPrefs.defaultView)
  const filter = param('status')
  const filterPriority = param('priority')
  const filterLabel = param('label')
  const filterAssignee = param('assignee')
  const filterDue = param('due')
  const filterAgent = param('agent')
  const searchQ = param('q', '')

  // `all` and `''` are the absence of a filter, so they are dropped rather than
  // written — the URL stays readable and only carries what is actually set.
  const patchParams = useCallback((patch, { replace = true } = {}) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '' || value === 'all') next.delete(key)
        else next.set(key, value)
      }
      return next
    }, { replace })
  }, [setSearchParams])

  // Switching view is a navigation, so it pushes; adjusting a filter replaces,
  // otherwise Back would walk one keystroke at a time.
  const setTab = useCallback((next) => patchParams({ tab: next }, { replace: false }), [patchParams])
  const setSearchQ = useCallback((next) => patchParams({ q: next }), [patchParams])

  const [showFilters, setShowFilters] = useState(false)
  const [showForm, setShowForm] = useState(false)
  // One panel at a time: each is a page's worth of controls, and two open at once
  // push the work off the screen.
  const [panel, setPanel] = useState(null)
  const [hot, setHot] = useState(null)
  const bulk = useBulkSelection(id)

  const { data: project, isLoading } = useQuery({
    queryKey: qk.project(id),
    queryFn: () => getProject(id),
  })

  // Feeds the palette's recency order (ADR-0067). Keyed on the loaded project,
  // not the route param, so a bad id never enters the switcher.
  useEffect(() => { if (project?.id) touchProject(project.id) }, [project?.id])

  const tasks = project?.tasks || []
  const labels = project?.labels || []
  const cycles = project?.cycles || []
  const topTasks = tasks.filter(t => t.parent_id == null)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: qk.project(id) })
    qc.invalidateQueries({ queryKey: qk.projects() })
  }

  const createSubtaskMut = useMutation({
    mutationFn: ({ parentId, title }) => createTask(id, { title, priority: 'medium', parent_id: parentId }),
    onSuccess: invalidate,
  })

  const updateMut = useMutation({
    mutationFn: ({ taskId, data }) => updateTask(id, taskId, data),
    onSuccess: invalidate,
  })

  const deleteMut = useMutation({
    mutationFn: (taskId) => deleteTask(id, taskId),
    onSuccess: invalidate,
  })

  const archiveMut = useMutation({
    mutationFn: () => updateProject(id, { status: project.status === 'archived' ? 'active' : 'archived' }),
    onSuccess: invalidate,
  })

  // The project list used to carry this on every row (ADR-0183). It sits beside archiving,
  // which is the way to put a project away without losing it.
  const deleteProjectMut = useMutation({
    mutationFn: () => deleteProject(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: qk.projects() }); navigate('/?tab=projects') },
  })

  const reorderMut = useMutation({
    mutationFn: (taskIds) => reorderTasks(id, taskIds),
    onSuccess: invalidate,
  })

  const handleUpdate = (taskId, data) => updateMut.mutate({ taskId, data })
  const handleDelete = (taskId) => deleteMut.mutate(taskId)
  const handleCreateSubtask = (parentId, title) => createSubtaskMut.mutate({ parentId, title })
  const handleReorder = (taskIds) => reorderMut.mutate(taskIds)

  const assignees = [...new Set(tasks.map(t => t.assignee).filter(Boolean))].sort()

  const agentNames = [...new Set(tasks.map(t => t.assigned_agent_name).filter(Boolean))].sort()

  const applyFilters = (list) => filterTasks(list, {
    status: filter,
    priority: filterPriority,
    label: filterLabel,
    assignee: filterAssignee,
    agent: filterAgent,
    due: filterDue,
  })

  const activeFilterCount = [filterPriority, filterLabel, filterAssignee, filterDue, filterAgent].filter(f => f !== 'all').length

  const applyFilterPatch = (patch) => patchParams(patch)

  const exportTasksToFile = async () => {
    const data = await exportTasks(id, 'json')
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `${project?.name || 'tasks'}.json`; a.click()
    URL.revokeObjectURL(url)
  }

  const deferredSearch = useDeferredValue(searchQ)
  const searchFiltered = deferredSearch.trim()
    ? tasks.filter(t =>
        t.title.toLowerCase().includes(deferredSearch.toLowerCase()) ||
        (t.description || '').toLowerCase().includes(deferredSearch.toLowerCase())
      )
    : null
  const filteredTopTasks = searchFiltered
    ? applyFilters(searchFiltered)
    : applyFilters(topTasks)

  // The same filter applied to the full task list, for the views that draw
  // subtasks too. Board/Timeline/Calendar/Table used to receive the *unfiltered*
  // list, so switching view silently changed what you were looking at.
  const filteredTasks = applyFilters(searchFiltered || tasks)

  // What went wrong first, then what is moving, then what is next. Within a state the
  // earliest due date leads, and undated work keeps the order it was given.
  const groups = GROUP_ORDER
    .map(status => [status, filteredTopTasks
      .filter(task => (GROUP_ORDER.includes(task.status) ? task.status : 'todo') === status)
      .sort((a, b) => (a.due_date || '9').localeCompare(b.due_date || '9') || (a.position ?? 0) - (b.position ?? 0))])
    .filter(([, list]) => list.length)

  const openQuickAdd = useCallback(() => {
    setShowForm(true)
    setTab('issues')
  }, [setTab])

  // `?new=task` is how the global `c` shortcut (and the palette carrying that
  // intent) asks for the create form. Consumed once, then stripped.
  useEffect(() => {
    if (searchParams.get('new') !== 'task') return
    openQuickAdd()
    patchParams({ new: null })
  }, [searchParams, openQuickAdd, patchParams])

  /* ── ?focus=<taskId> — arriving at one row (ADR-0147) ────────────────────
     Every Overview entry that names a task links here. The row is marked with
     `data-focus-id` in all five views, so landing is one document query — but the
     row can legitimately be absent, and each reason has a different answer:

       pass 0  a filter (or the search box) is hiding it     -> relax them and retry
       pass 1  the current view cannot draw it at all         -> switch to the issue list
       pass 2  it is genuinely not on this page               -> the node page, which
                                                                 can always draw it

     The ladder is a state machine rather than a chain of effects because none of
     these rungs changes `focus` — without an explicit pass counter the hook's effect
     would not re-run and only the first rung would ever be tried.

     `focus` is stripped once the row is found, like `?new=` above: a reload or a
     Back should not re-scroll and re-flash a row the user has since scrolled away
     from. `replace` throughout, so none of this leaves rungs in the history. */
  const focusId = searchParams.get('focus')
  const [focusPass, setFocusPass] = useState(0)
  // A new link resets the ladder; without this a second jump inherits the previous
  // one's exhausted pass count and skips straight to the node page.
  useEffect(() => { setFocusPass(0) }, [focusId])

  const handleFocusMissing = useCallback(() => {
    if (!focusId) return
    const filtered = activeFilterCount > 0 || filter !== 'all' || searchQ.trim() !== ''
    if (focusPass === 0 && filtered) {
      patchParams({ status: null, priority: null, label: null, assignee: null, due: null, agent: null, q: null })
      setFocusPass(1)
      return
    }
    if (focusPass <= 1 && tab !== 'issues') {
      setTab('issues')
      setFocusPass(2)
      return
    }
    navigate(`/n/${focusId}`, { replace: true })
  }, [focusId, focusPass, activeFilterCount, filter, searchQ, tab, patchParams, setTab, navigate])

  useFocusRow(focusId, {
    pass: focusPass,
    enabled: !isLoading && !!project,
    onLanded: () => patchParams({ focus: null }),
    onMissing: handleFocusMissing,
  })

  if (isLoading) return (
    <div className={s.loadingWrapper} role="status" aria-label={t('loading')} />
  )

  if (!project) return <div className={s.notFound}>{t('project.notFound')}</div>

  const shareNote = [
    project.share_pin_set ? t('project.sharePinProtected') : null,
    project.share_expires_at ? t('project.shareExpires', { when: new Date(project.share_expires_at).toLocaleString() }) : null,
  ].filter(Boolean).join(' · ')
  const activeCycles = cycles.filter(c => c.status === 'active').length
  const showOnly = (panel) => () => setPanel(cur => (cur === panel ? null : panel))

  return (
    <div className={s.container}>
      <ProjectScene project={project} hot={hot}>
        {/* One button, one panel: link, calendar feed, PIN, expiry, guest notes and
            view count all live in the shared share panel (ADR-0073). */}
        <button type="button" onClick={showOnly('share')} aria-expanded={panel === 'share'} data-tour="project-share" title={shareNote || t('project.shareHint')}>
          {t('project.share')}
        </button>
        <span data-tour="project-agent">
          <OverflowMenu
            text={t('project.more')}
            label={t('project.more')}
            icon={<span />}
            items={[
              { key: 'cicd', label: t('project.cicd'), onClick: showOnly('cicd') },
              { key: 'labels', label: t('project.labelsMenu'), onClick: showOnly('labels') },
              { key: 'agent', label: t('project.agent'), onClick: showOnly('agent') },
              { key: 'relations', label: t('project.relations'), onClick: showOnly('relations') },
              { key: 'import', label: t('project.importExport'), onClick: showOnly('import') },
              { key: 'export', label: t('project.exportFile'), onClick: exportTasksToFile },
              { key: 'archive', label: project.status === 'archived' ? t('project.unarchive') : t('project.archive'), onClick: () => archiveMut.mutate() },
              { key: 'delete', label: t('project.delete'), onClick: () => { if (confirm(t('scene.confirmDelete', { name: project.name }))) deleteProjectMut.mutate() } },
            ]}
          />
        </span>
        <button type="button" data-primary onClick={() => setShowForm(v => !v)} data-tour="project-new-issue">
          {t('project.newIssue')}
        </button>
      </ProjectScene>

      <div className={s.bar}>
        <div className={s.tabRow} data-tour="project-tabs">
          {[
            ['issues', t('project.issues')], ['board', t('project.board')], ['timeline', t('project.timeline')],
            ['calendar', t('project.calendar')], ['table', t('project.table')], ['cycles', t('project.cycles')],
          ].map(([key, label]) => (
            <button key={key} type="button" className={`${s.tab} ${tab === key ? s.tabActive : ''}`} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>
              {label}{key === 'cycles' && activeCycles > 0 && <span className={s.tabCount}> {activeCycles}</span>}
            </button>
          ))}
        </div>
        {/* The filter strip belongs to the project's tasks, not to one view of them:
            it is drawn for every task tab so switching view can never silently drop
            the filter you set. Cycles are not tasks. */}
        {tab !== 'cycles' && (
          <div className={s.filters} data-tour="project-filters">
            <TaskFiltersPanel
              projectId={id}
              filters={{ status: filter, priority: filterPriority, label: filterLabel, assignee: filterAssignee, due: filterDue, agent: filterAgent }}
              setFilters={applyFilterPatch}
              searchQ={searchQ}
              setSearchQ={setSearchQ}
              showFilters={showFilters}
              setShowFilters={setShowFilters}
              activeFilterCount={activeFilterCount}
              // The strip counts what the view below it draws. The Issues list nests
              // subtasks under their parent and the other views give each one a row of
              // its own (ADR-0094), so a single set here would have the strip saying 6
              // beside a board holding 10 cards.
              topTasks={tab === 'issues' ? topTasks : tasks}
              labels={labels}
              assignees={assignees}
              agentNames={agentNames}
              bulkMode={bulk.active}
              onToggleBulk={bulk.toggleActive}
              // Bulk selection needs the checkbox column, which only the Issues
              // list draws — offering the toggle elsewhere would do nothing.
              showBulk={tab === 'issues'}
            />
          </div>
        )}
      </div>

      <div className={s.panels}>
        {panel === 'share' && <NodeShareFacet node={project} subscribable invalidateKeys={[['project', id]]} />}
        {panel === 'cicd' && (
          <div className="kt-inline-panel">
            <h2 className={s.panelTitle}>{t('project.cicd')}</h2>
            <p className={s.panelNote}>{t('project.cicdHint')}</p>
            <WebhookPanel taskId={project.id} />
            <div style={{ marginTop: 12 }}>
              <BuildHistoryPanel taskId={project.id} />
            </div>
          </div>
        )}
        {panel === 'labels' && <LabelManager labels={labels} projectId={id} shown />}
        <AgentInstructionsPanel open={panel === 'agent'} project={project} />
        {panel === 'import' && <ImportPanel projectId={id} onClose={() => setPanel(null)} />}

        {/* Containers nested under this project (ADR-0065): their tasks are counted in
            the header total but are not on this page's list. */}
        <ChildContainersPanel nodeId={id} />

        {/* And what the project itself is attached to (ADR-0155). `nodeHref` sends a
            project to this page, never to `/n/{id}`, so until now nothing in the app
            linked a project to its own relations — filing it under an identity meant
            finding it on the Data page. Kept in the menu; the work comes first. */}
        {panel === 'relations' && (
          <NodeRelationsPanel
            nodeId={id}
            nodeType="project"
            onChanged={() => qc.invalidateQueries({ queryKey: qk.project(id) })}
          />
        )}
      </div>

      {/* New issue form */}
      <TaskCreateForm
        showForm={showForm}
        labels={labels}
        onCancel={() => setShowForm(false)}
        projectId={id}
      />

      {/* Tab content */}
      <div className={s.tabContent}>

        {/* Issues */}
        {tab === 'issues' && (
          <div data-tour="project-rows">
            {/* Bulk action bar */}
            {bulk.active && bulk.count > 0 && (
              <BulkToolbar
                selectedCount={bulk.count}
                onSetStatus={(status) => bulk.apply({ status })}
                onSetPriority={(priority) => bulk.apply({ priority })}
                onPin={() => bulk.apply({ is_pinned: true })}
                onClear={bulk.clear}
              />
            )}

            {filteredTopTasks.length === 0 ? (
              <div className={s.emptyState}>
                {filter === 'all'
                  ? t('project.noIssuesCreated')
                  : t('project.noIssuesWithStatus', { status: filter === 'in_progress' ? t('inProgress') : t(filter) })}
              </div>
            ) : (
              groups.map(([status, list]) => (
                <section key={status}>
                  <h2 className={s.groupTitle}>{t(STATUS_MAP[status]?.labelKey || status)}</h2>
                  {list.map(task => (
                    <div key={task.id} className={s.line}>
                      {bulk.active && (
                        <input
                          type="checkbox"
                          aria-label={task.title}
                          checked={bulk.isSelected(task.id)}
                          onChange={e => bulk.toggleTask(task.id, e.target.checked)}
                        />
                      )}
                      <IssueRow
                        task={task}
                        projectId={id}
                        onUpdate={handleUpdate}
                        onDelete={handleDelete}
                        onCreateSubtask={handleCreateSubtask}
                        allTasks={tasks}
                        projectLabels={labels}
                        focusId={focusId}
                        onHover={setHot}
                      />
                    </div>
                  ))}
                </section>
              ))
            )}
          </div>
        )}

        {/* Board */}
        {tab === 'board' && (
          <BoardView tasks={filteredTasks} onHover={setHot} onUpdate={handleUpdate} onDelete={handleDelete} onReorder={handleReorder} wipLimits={project?.wip_limits || {}} />
        )}

        {/* Calendar */}
        {tab === 'calendar' && (
          <CalendarView tasks={filteredTasks} onUpdateTask={(taskId, data) => handleUpdate(taskId, data)} projectId={id} />
        )}

        {/* Timeline */}
        {tab === 'timeline' && (
          <div>
            <div className={s.timelineHint}>
              <Trans
                i18nKey="project.timelineHint"
                components={[<span key="0" />, <strong key="1" className={s.timelineHintStrong} />, <span key="2" />, <strong key="3" className={s.timelineHintStrong} />]}
              />
            </div>
            <GanttChart tasks={filteredTasks} onUpdateTask={(taskId, data) => handleUpdate(taskId, data)} />
          </div>
        )}

        {/* Table */}
        {tab === 'table' && (
          <TableView tasks={filteredTasks} projectId={id} labels={labels} cycles={cycles} onUpdate={handleUpdate} onReorder={handleReorder} />
        )}

        {/* Cycles */}
        {tab === 'cycles' && (
          <CyclePanel cycles={cycles} tasks={tasks} projectId={id} />
        )}
      </div>

    </div>
  )
}
