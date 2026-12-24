import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { getNode, getNodeTypes, getContainedTasks, getContainerSubtree, updateTask, deleteTask } from '../api/client'
import { qk } from '../api/queryKeys'
import NodeShareFacet from '../components/NodeShareFacet'
import NodeRelationsPanel from '../components/NodeRelationsPanel'
import ChildContainersPanel from '../components/ChildContainersPanel'
import useFocusRow from '../hooks/useFocusRow'
import { DARK } from '../constants/theme'
import { hasNodeRole } from '../constants/nodeRoles'
import BoardView from '../components/BoardView'
import TableView from '../components/TableView'
import EmptyState from '../components/shared/EmptyState'
import AncestryTrail from '../components/shared/AncestryTrail'

// Container view for user-defined container types (ADR-0037): the same
// board/table machinery as ProjectDetail, fed from the generic
// /nodes/{id}/contained-tasks endpoint. Sharing is *not* project-only — a
// shareable container gets the same panel every other type does (ADR-0039,
// ADR-0073), rendered below. Cycles, labels and integrations still are: a
// project keeps its richer dedicated page.

export default function ContainerView() {
  const { id } = useParams()
  const { t } = useTranslation()
  const qc = useQueryClient()

  const { data: node, isLoading, isError } = useQuery({ queryKey: qk.node(id), queryFn: () => getNode(id) })
  const { data: tasks = [], isSuccess: listed } = useQuery({
    queryKey: qk.containedTasks(id),
    queryFn: () => getContainedTasks(id),
    enabled: !!node,
  })
  const { data: nodeTypes = [] } = useQuery({ queryKey: qk.nodeTypes(), queryFn: getNodeTypes, staleTime: 300000 })
  // Subtree rollup (ADR-0065): the board below shows this container's direct tasks,
  // the header counts everything it transitively contains. Server-computed — the
  // difference between the two numbers is exactly what used to go missing.
  const { data: subtree } = useQuery({
    queryKey: qk.containerSubtree(id),
    queryFn: () => getContainerSubtree(id),
    enabled: !!node,
  })
  const nestedTaskCount = subtree ? subtree.total_tasks - subtree.direct_task_count : 0

  const [view, setView] = useState('table')
  const [search, setSearch] = useState('')

  const typeMeta = nodeTypes.find(nt => nt.key === node?.type)

  // Task mutations reuse the project-scoped endpoint via the task's compat
  // project_id (its oldest membership). Tasks with no project stay read-only.
  const updateMut = useMutation({
    mutationFn: ({ projectId, taskId, data }) => updateTask(projectId, taskId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.containedTasks(id) })
      qc.invalidateQueries({ queryKey: qk.projects() })
    },
  })
  const handleUpdate = (taskId, data) => {
    const task = tasks.find(x => x.id === taskId)
    if (task?.project_id) updateMut.mutate({ projectId: task.project_id, taskId, data })
  }
  const deleteMut = useMutation({
    mutationFn: ({ projectId, taskId }) => deleteTask(projectId, taskId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.containedTasks(id) })
      qc.invalidateQueries({ queryKey: qk.projects() })
    },
  })
  const handleDelete = (taskId) => {
    const task = tasks.find(x => x.id === taskId)
    if (task?.project_id) deleteMut.mutate({ projectId: task.project_id, taskId })
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return tasks
    return tasks.filter(x => (x.title || '').toLowerCase().includes(q))
  }, [tasks, search])

  // `?focus=` means here what it means on a project: that row, in view and lit. A task
  // that is not on this list still has its own page.
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const focusId = params.get('focus')
  useFocusRow(focusId, {
    enabled: listed,
    onLanded: () => setParams({}, { replace: true }),
    onMissing: () => navigate(`/n/${focusId}`, { replace: true }),
  })

  if (isLoading) return <div className="kt-page"><div style={{ fontSize: 13.5, color: DARK.textDim }}>{t('loading')}</div></div>
  if (isError || !node) {
    return <div className="kt-page"><EmptyState message={t('nodePage.notFound')} /></div>
  }

  return (
    <div className="kt-page">
      <div className="kt-page-header">
        <div className="kt-page-heading">
          {/* Where this container sits (ADR-0094) — a container one level down used to
              open with no sign that anything was above it. */}
          <AncestryTrail nodeId={id} className="kt-ancestry" self={{ id, title: node.title, type: node.type }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, color: 'var(--kt-muted)' }}>
              {typeMeta?.label || node.type}
            </span>
            <h1 className="kt-page-title" style={{ margin: 0 }}>
              {node.title || <em style={{ color: DARK.textDim }}>{t('nodePage.untitled')}</em>}
            </h1>
            <span style={{ fontSize: 13.5, color: DARK.textDim }}>
              {t('containerView.count', { n: subtree?.total_tasks ?? tasks.length })}
              {nestedTaskCount > 0 && ` ${t('containers.nestedNote', { n: nestedTaskCount })}`}
            </span>
          </div>
        </div>
      </div>

      {hasNodeRole(typeMeta, 'shareable') && (
        <NodeShareFacet node={node} subscribable={hasNodeRole(typeMeta, 'subscribable')} />
      )}

      {/* What this container is attached to, editable here (ADR-0155). This page used
          to carry a link to `/n/{id}` and nothing else, so saying "this belongs to that
          identity" meant leaving the page you were standing on. Closed by default: the
          subject here is the work, and the relations are what you come looking for. */}
      <NodeRelationsPanel
        nodeId={id}
        nodeType={node.type}
        heading={t('containerView.relations')}
        collapsible
        defaultOpen={false}
      />

      <ChildContainersPanel nodeId={id} />


      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '0 1 260px' }}>
          <Search size={12} color={DARK.textDim} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)' }} />
          <input
            className="kt-input" style={{ width: '100%', paddingLeft: 26 }}
            placeholder={t('containerView.searchPlaceholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
          {['table', 'board'].map(v => (
            <button
              key={v}
              className={view === v ? 'kt-btn kt-btn-primary' : 'kt-btn'}
              onClick={() => setView(v)}
            >
              {t(`containerView.view.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {tasks.length === 0 ? (
        // "Nothing here" is only true if nothing is nested either — otherwise the
        // work is real and one level down, which is what the panel above lists.
        <EmptyState
          message={t('containerView.empty')}
          hint={nestedTaskCount > 0 ? t('containers.emptyButNested', { n: nestedTaskCount }) : t('containerView.emptyHint')}
        />
      ) : view === 'board' ? (
        <BoardView
          tasks={filtered}
          projectCode=""
          onUpdate={handleUpdate}
          onDelete={handleDelete}
          onReorder={() => {}}
          wipLimits={{}}
        />
      ) : (
        <TableView
          tasks={filtered}
          projectId={null}
          labels={[]}
          cycles={[]}
          onUpdate={handleUpdate}
          onReorder={() => {}}
        />
      )}
    </div>
  )
}
