import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getNode, getNodeTypes, getContainedTasks, getContainerSubtree, updateNode, deleteNode } from '../api/client'
import { qk } from '../api/queryKeys'
import NodeShareFacet from '../components/NodeShareFacet'
import NodeRelationsPanel from '../components/NodeRelationsPanel'
import ChildContainersPanel from '../components/ChildContainersPanel'
import useFocusRow from '../hooks/useFocusRow'
import { hasNodeRole } from '../constants/nodeRoles'
import { STATUS_MAP } from '../constants/theme'
import { kindName } from '../utils/kindName'
import { taskHref } from '../utils/nodeHref'
import { foldTasks, NEXT_UP_REASONS } from '../utils/workUnits'
import { reasonLabel, reasonTone } from '../components/overview/reasonLabel'
import { subtaskNote } from '../utils/overviewRows'
import BoardView from '../components/BoardView'
import AncestryTrail from '../components/shared/AncestryTrail'
import s from './ContainerView.module.css'

const RANK = Object.fromEntries(NEXT_UP_REASONS.map((reason, i) => [reason, i]))
// What needs somebody first, finished work last; the server's order inside each.
const standing = u => (u.status === 'done' ? 99 : RANK[u.reason] ?? 50)

/**
 * A container that is not a project (ADR-0037, ADR-0193): what it holds and how that
 * stands. One sentence from the server's rollup of the whole subtree (ADR-0065), the
 * containers inside as rows, and the tasks filed here directly when there are any.
 * Cycles, labels and integrations stay a project's.
 */
export default function ContainerView() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()

  const { data: node, isLoading, isError } = useQuery({ queryKey: qk.node(id), queryFn: () => getNode(id) })
  const { data: tasks = [], isSuccess: listed, isError: tasksFailed } = useQuery({
    queryKey: qk.containedTasks(id),
    queryFn: () => getContainedTasks(id),
    enabled: !!node,
  })
  const { data: nodeTypes = [] } = useQuery({ queryKey: qk.nodeTypes(), queryFn: getNodeTypes, staleTime: 300000 })
  const { data: subtree, isError: subtreeFailed } = useQuery({
    queryKey: qk.containerSubtree(id),
    queryFn: () => getContainerSubtree(id),
    enabled: !!node,
  })

  const [view, setView] = useState('list')
  const [search, setSearch] = useState('')
  const [panel, setPanel] = useState(null)
  const showOnly = name => () => setPanel(cur => (cur === name ? null : name))
  // The empty line's button stands below the panel it opens, so focus goes up to the
  // panel with it: left on the button, the next Tab would lead away from what just opened.
  const panelRef = useRef(null)
  const fromBelow = useRef(false)
  const openAbove = name => () => { fromBelow.current = true; setPanel(name) }
  useEffect(() => {
    if (fromBelow.current && panel) panelRef.current?.focus()
    fromBelow.current = false
  }, [panel])

  const typeMeta = nodeTypes.find(nt => nt.key === node?.type)

  // The board writes a task as the node it is, in a project or not: the server runs
  // the same reactions for both (`dispatch_node_updated`).
  const settled = () => {
    qc.invalidateQueries({ queryKey: qk.containedTasks(id) })
    qc.invalidateQueries({ queryKey: qk.containerSubtree(id) })
    qc.invalidateQueries({ queryKey: qk.projects() })
  }
  const updateMut = useMutation({ mutationFn: ({ taskId, data }) => updateNode(taskId, data), onSuccess: settled })
  const deleteMut = useMutation({ mutationFn: taskId => deleteNode(taskId), onSuccess: settled })
  const handleUpdate = (taskId, data) => updateMut.mutate({ taskId, data })
  const handleDelete = taskId => deleteMut.mutate(taskId)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? tasks.filter(x => (x.title || '').toLowerCase().includes(q)) : tasks
  }, [tasks, search])
  const units = useMemo(() => {
    const list = foldTasks(filtered)
    return list.map((u, i) => [u, i]).sort((a, b) => standing(a[0]) - standing(b[0]) || a[1] - b[1]).map(([u]) => u)
  }, [filtered])

  // `?focus=` means here what it means on a project: that row, in view and lit. A task
  // that is not on this list still has its own page.
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const focusId = params.get('focus')
  // A subtask has no row of its own on the list: the one it is counted on is lit.
  const focusRow = useMemo(() => {
    const up = new Map(tasks.map(x => [x.id, x.parent_id]))
    const seen = new Set()
    let at = focusId
    while (up.has(up.get(at)) && !seen.has(at)) { seen.add(at); at = up.get(at) }
    return at
  }, [tasks, focusId])
  useFocusRow(focusRow, {
    enabled: listed,
    onLanded: () => setParams({}, { replace: true }),
    onMissing: () => navigate(`/n/${focusId}`, { replace: true }),
  })

  if (isLoading) return <div className="kt-page"><p className={s.quiet}>{t('loading')}</p></div>
  if (isError || !node) return <div className="kt-page"><p className={s.quiet}>{t('nodePage.notFound')}</p></div>

  const day = iso => (iso ? new Date(iso).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' }) : '')
  // The date its words are read off: a subtask's when that is the late one (ADR-0183).
  const when = u => u.reasonDate ?? u.due_date
  const said = u => (u.reason ? reasonLabel(u, t) : STATUS_MAP[u.status] ? t(STATUS_MAP[u.status].labelKey) : u.status || '')
  const shareable = hasNodeRole(typeMeta, 'shareable')
  const failed = subtreeFailed || tasksFailed
  const empty = !failed && listed && subtree && !subtree.total_tasks && !subtree.children?.length && !tasks.length
  // One container inside and nothing filed here: its row says all there is to say, and
  // a sentence above it would say the same numbers twice or leave the failed ones out.
  const oneRow = subtree?.children?.length === 1 && !subtree.direct_task_count
  // A full-width full stop brings its own space.
  const gap = t('scene.stop') === '.' ? ' ' : ''

  return (
    <div className={`kt-page ${s.page}`}>
      {/* Where this container sits (ADR-0094). */}
      <AncestryTrail nodeId={id} className="kt-ancestry" self={{ id, title: node.title, type: node.type }} />
      <p className={s.kind}>{kindName(node.type, { t, types: new Map([[node.type, typeMeta]]) })}</p>
      <h1 className="kt-page-title">{node.title || t('nodePage.untitled')}</h1>

      {subtree && !empty && !oneRow && (
        <p className={s.state}>
          {subtree.late > 0 && <><b className={s.late}>{t('scene.late', { count: subtree.late })}</b>{t('scene.stop')}{gap}</>}
          {subtree.failed > 0 && <><b className={s.failed}>{t('scene.failed', { count: subtree.failed })}</b>{t('scene.stop')}{gap}</>}
          {subtree.total_tasks > 0 && <>{subtree.in_progress > 0 ? t('scene.moving', { count: subtree.in_progress }) : t('scene.nothingMoving')}{gap}</>}
          <span className={s.quiet}>
            {subtree.total_tasks ? t('scene.doneOf', { done: subtree.done_tasks, total: subtree.total_tasks }) : t('scene.noTasks')}
          </span>
        </p>
      )}
      <div className={s.actions}>
        {shareable && (
          <button type="button" onClick={showOnly('share')} aria-expanded={panel === 'share'}>{t('project.share')}</button>
        )}
        <button type="button" onClick={showOnly('relations')} aria-expanded={panel === 'relations'}>{t('project.relations')}</button>
      </div>

      {/* Sharing and what this is attached to (ADR-0073, ADR-0155) are asked for; what
          it holds comes first. */}
      {panel === 'share' && (
        <div className={s.panel}>
          <NodeShareFacet node={node} subscribable={hasNodeRole(typeMeta, 'subscribable')} />
        </div>
      )}
      {panel === 'relations' && (
        <div className={s.panel} ref={panelRef} tabIndex={-1} role="region" aria-label={t('project.relations')}>
          <NodeRelationsPanel nodeId={id} nodeType={node.type} onChanged={settled} />
        </div>
      )}

      <div className={s.section}>
        <ChildContainersPanel nodeId={id} />
        {failed && <p className={s.rest} role="status">{t('containerView.error')}</p>}
        {empty && (
          <p className={s.rest}>
            {t('containerView.empty')}{' '}
            <button type="button" className={s.link} onClick={panel === 'relations' ? showOnly('relations') : openAbove('relations')} aria-expanded={panel === 'relations'}>{t('containerView.openRelations')}</button>
          </p>
        )}
      </div>

      {tasks.length > 0 && (
        <section aria-labelledby="filed-here">
          <div className={s.bar}>
            <h2 id="filed-here">{t('containerView.here')}</h2>
            <div className={s.views} role="group" aria-label={t('containerView.views')}>
              {['list', 'board'].map(v => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(`containerView.view.${v}`)}</button>
              ))}
            </div>
            <input
              className={`kt-input ${s.find}`}
              placeholder={t('containerView.searchPlaceholder')}
              aria-label={t('containerView.searchPlaceholder')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          {view === 'board' ? (
            <BoardView
              tasks={filtered}
              projectCode=""
              onUpdate={handleUpdate}
              onDelete={handleDelete}
              onReorder={() => {}}
              wipLimits={{}}
            />
          ) : units.length === 0 ? (
            <p className={s.rest}>{t('containerView.noMatch')}</p>
          ) : (
            units.map(u => (
              <Link key={u.id} to={taskHref(u)} className={`${s.task}${u.status === 'done' ? ` ${s.finished}` : ''}`} data-focus-id={u.id}>
                <b>
                  {u.title || t('nodePage.untitled')}
                  {/* The sentence above counts it as in progress; a row that gives another
                      reason still says so, or that number has no row to be found in. */}
                  {[u.inProgress && u.reason !== 'inProgress' && t('inProgress'), subtaskNote(u, t)].filter(Boolean).map(words => (
                    <em key={words}><span className="kt-sr-only">{t('scene.comma')}</span>{words}</em>
                  ))}
                </b>
                <small>{u.assignee || u.assigned_agent_name || ''}</small>
                <time dateTime={when(u) || undefined}>{day(when(u))}</time>
                <span className={u.reason ? s[reasonTone(u.reason)] : undefined}>{said(u)}</span>
              </Link>
            ))
          )}
        </section>
      )}
    </div>
  )
}
