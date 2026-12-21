import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { STATUS_COLOR } from '../../constants/theme'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'
import { activityHref } from '../../utils/nodeHref'
import s from '../../pages/Dashboard.module.css'

/**
 * The dot beside a row. A colour here means a task state and nothing else
 * (ADR-0088, ADR-0174): a status change takes the colour of the state it moved
 * *to*, and every other row is neutral. It used to be amber for any status
 * change — "moved to done" in the brand colour — plus two hardcoded hexes that
 * ignored the light theme, and a glow built as `${var(...)}88`, which the
 * browser drops silently.
 */
function dotColor(activity) {
  if (activity.action === 'task.status_changed') {
    return STATUS_COLOR[activity.meta?.new_status] || 'var(--kt-faint)'
  }
  return 'var(--kt-faint)'
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const secs = Math.floor(diff / 1000)
  if (secs < 60) return `${secs}s`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h`
  return `${Math.floor(hrs / 24)}d`
}

/**
 * The live-signals feed (ADR-0147).
 *
 * Every row already knew what it happened to — `ActivityLogOut` carries `task_id`,
 * `project_id` and the resolved `node_type` — and rendered it as text you could not
 * click. A row whose subject is reachable is a button; a row whose subject is not
 * (a delete, a system event naming nothing) stays a plain div rather than becoming a
 * button that goes nowhere, which is the whole difference between "this line is a
 * link" and "the app ignores clicks here for reasons you cannot see".
 */
export default function ActivityFeed({ activities }) {
  const { t } = useTranslation()
  const typeByKey = useNodeTypeMap()
  if (!activities || activities.length === 0) {
    return (
      <div className={s.activityEmpty}>
        {t('dashboard.noActivityYet')}
      </div>
    )
  }
  return (
    <div>
      {activities.map((a, i) => {
        const href = activityHref(a, typeByKey)
        const body = (
          <>
            <div className={s.activityDot} style={{ background: dotColor(a) }} />
            <div className={s.activityContent}>
              <div className={s.activityDetail}>{a.detail}</div>
              <div className={s.activityMeta}>
                {a.actor && <span>{a.actor}</span>}
                <span>{t('dashboard.timeAgo', { time: timeAgo(a.created_at) })}</span>
              </div>
            </div>
          </>
        )
        const style = {
          borderBottom: i < activities.length - 1 ? '1px solid var(--kt-line)' : 'none',
          animationDelay: `${i * 0.04}s`,
        }
        // A real link (ADR-0174), so a row can be opened in a new tab, copied, or
        // previewed by hovering — a button calling navigate() could do none of that.
        return href ? (
          <Link key={a.id || i} to={href} className={`${s.activityItem} ${s.activityItemLink}`} style={style}>
            {body}
          </Link>
        ) : (
          <div key={a.id || i} className={s.activityItem} style={style}>{body}</div>
        )
      })}
    </div>
  )
}
