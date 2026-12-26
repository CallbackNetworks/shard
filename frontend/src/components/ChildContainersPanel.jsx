import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { getContainerSubtree } from '../api/client'
import { qk } from '../api/queryKeys'
import { nodeHref } from '../utils/nodeHref'
import { kindName } from '../utils/kindName'
import { useNodeTypeMap } from '../hooks/useNodeTypeMap'
import s from './ChildContainersPanel.module.css'

// The level below this one (ADR-0065). A container's `contains` children split into
// tasks (the board) and containers; every view used to read only the task half, so a
// container nested under this one — and all the work inside it — was invisible here.
// Every number comes from the server, never recomputed from the tasks on screen.
//
// Where a child opens is `nodeHref` and nothing local (ADR-0156): this panel used to
// call a second rule that sent a goal to the *list* of goals, so clicking one child
// container opened a page about all of them.
//
// A row each, in the Overview's columns (ADR-0193): how much is done, and how much of
// it is late or failed, counted as units of work (ADR-0183).
export default function ChildContainersPanel({ nodeId }) {
  const { t } = useTranslation()
  const { data: subtree } = useQuery({
    queryKey: qk.containerSubtree(nodeId),
    queryFn: () => getContainerSubtree(nodeId),
    enabled: !!nodeId,
  })
  const typeByKey = useNodeTypeMap()

  const children = subtree?.children || []
  if (children.length === 0) return null

  return (
    <section className={s.panel} aria-label={t('containers.inside')}>
      <div className={s.heads} aria-hidden="true">
        <span>{t('containers.inside')}</span>
        <span>{t('containers.kind')}</span>
        <span>{t('overview.colDone')}</span>
        <span>{t('overview.colLate')}</span>
        <span>{t('overview.colFailed')}</span>
      </div>
      {children.map((child, i) => {
        const kind = kindName(child.type, { t, types: typeByKey })
        return (
          <Link key={child.id} to={nodeHref(child, typeByKey)} className={`${s.row}${i === children.length - 1 ? ` ${s.end}` : ''}`}>
            <b>{child.title || t('nodePage.untitled')}</b>
            <small>
              {kind}
              {child.child_container_count > 0 && `${t('scene.comma')}${t('containers.deeper', { count: child.child_container_count })}`}
            </small>
            <span className={s.done}>
              {child.total_tasks ? <>{t('overview.doneOf', { done: child.done_tasks, total: child.total_tasks })}<u> {t('overview.doneWord')}</u></> : t('scene.noTasks')}
            </span>
            {/* The heads name these columns for the eye only; each number carries its
                word, clipped where the head is in sight and shown on a phone. */}
            <span className={s.wrong}>
              {child.late > 0 ? <span className={s.late}>{child.late}<u> {t('overview.lateWord')}</u></span> : <i />}
              {child.failed > 0 ? <span className={s.failed}>{child.failed}<u> {t('overview.failedWord')}</u></span> : <i />}
            </span>
          </Link>
        )
      })}
    </section>
  )
}
