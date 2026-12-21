import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { densityCount } from '../../utils/uiPrefs'
import ActivityFeed from './ActivityFeed'
import s from '../../pages/Dashboard.module.css'
import n from './NextUp.module.css'
import { taskHref, nodeHref } from '../../utils/nodeHref'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'

const DAY_MS = 24 * 60 * 60 * 1000

/** The words on a row's reason chip — the reason plus, where it has one, how far. */
function reasonLabel(task, t, now) {
  const due = task.due_date ? new Date(task.due_date).getTime() : null
  switch (task.reason) {
    case 'overdue':
      return t('dashboard.reasonOverdue', { count: Math.max(1, Math.floor((now - due) / DAY_MS)) })
    case 'dueSoon': {
      const days = Math.floor((due - now) / DAY_MS)
      return days <= 0 ? t('dashboard.reasonDueToday') : t('dashboard.reasonDueIn', { count: days })
    }
    case 'failed':
      return t('failed')
    case 'inProgress':
      return t('inProgress')
    case 'high':
      return t('dashboard.reasonHigh')
    default:
      return ''
  }
}

/**
 * The one list on the Overview that names work (ADR-0173).
 *
 * It replaces a 150px "124 ACTIVE" headline and four lanes. The headline was the
 * largest thing on the page and was a total, not an action; the lanes overlapped
 * and the first of them held 106 of 124 open tasks, so it ranked nothing. Here
 * each open task gets at most one reason (`nextUpReason`) and the list is sorted
 * by it — so the top row is the answer to "what should I do now", and the chip on
 * it says why. The rest of the queue is one link away, not on this screen.
 */
export function NextUp({ command }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { nextUp, metrics } = command
  const now = Date.now()
  const shown = nextUp.slice(0, densityCount(7))

  return (
    <section className={n.panel} aria-labelledby="next-up-title">
      <header className={n.header}>
        <h2 id="next-up-title" className={n.title}>{t('dashboard.nextUp')}</h2>
        <button type="button" className={n.openLink} onClick={() => navigate('?tab=tasks&only=active')}>
          {t('dashboard.openTasks', { count: metrics.open })}
          <ArrowRight size={12} aria-hidden="true" />
        </button>
      </header>
      {shown.length === 0 ? (
        <p className={n.empty}>{t('dashboard.nextUpEmpty')}</p>
      ) : (
        <ol className={n.list}>
          {shown.map(task => (
            <li key={`${task.projectId}-${task.id}`}>
              <button type="button" className={n.row} onClick={() => navigate(taskHref(task))}>
                <span className={`${n.reason} ${n[task.reason] || ''}`}>{reasonLabel(task, t, now)}</span>
                <span className={n.taskTitle}>{task.title}</span>
                <span className={n.project}>{task.projectName}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {nextUp.length > shown.length && (
        <footer className={n.footer}>
          {t('dashboard.nextUpMore', { shown: shown.length, count: nextUp.length })}
        </footer>
      )}
    </section>
  )
}

function BriefingList({ items, renderItem, empty }) {
  if (!items.length) return <div className={s.briefingEmpty}>{empty}</div>
  return (
    <div className={s.briefingList}>
      {items.map(renderItem)}
    </div>
  )
}

/**
 * A briefing line is a named record — a goal, an open decision — and naming one
 * without offering a way to open it is the whole defect (ADR-0147). `nodeHref`
 * decides the destination rather than this component, so a goal and a decision are
 * routed by the same rule that routes them from the ancestry strip and the palette.
 */
function BriefingRow({ node, state, typeByKey, navigate }) {
  const href = node?.id ? nodeHref(node, typeByKey) : null
  const Row = href ? 'button' : 'div'
  return (
    <Row
      type={href ? 'button' : undefined}
      onClick={href ? () => navigate(href) : undefined}
      className={`${s.briefingItem} ${href ? s.briefingItemLink : ''}`}
    >
      <span>{node.title || node.name || node.description || node.id}</span>
      <em>{state}</em>
    </Row>
  )
}

export function OpsSidebar({ command }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const typeByKey = useNodeTypeMap()
  const { briefing } = command

  return (
    <aside className={s.opsSidebar}>
      <div className={s.opsPanel}>
        <div className={s.opsPanelTitle}>{t('dashboard.liveSignals')}</div>
        <ActivityFeed activities={briefing.recentActivity} />
      </div>
      <div className={s.opsPanel}>
        <div className={s.opsPanelTitle}>{t('dashboard.briefing')}</div>
        <div className={s.briefingGrid}>
          <section>
            <b>{t('nav.goals')}</b>
            <BriefingList
              items={briefing.activeGoals}
              empty={t('dashboard.noGoalSignals')}
              renderItem={(goal, index) => (
                <BriefingRow
                  key={goal.id || index}
                  node={{ ...goal, type: goal.type || 'goal' }}
                  state={goal.status || 'active'}
                  typeByKey={typeByKey}
                  navigate={navigate}
                />
              )}
            />
          </section>
          <section>
            <b>{t('nav.decisions')}</b>
            <BriefingList
              items={briefing.pendingDecisions}
              empty={t('dashboard.noDecisionSignals')}
              renderItem={(decision, index) => (
                <BriefingRow
                  key={decision.id || index}
                  node={{ ...decision, type: decision.type || 'decision' }}
                  state={decision.decision_status || 'proposed'}
                  typeByKey={typeByKey}
                  navigate={navigate}
                />
              )}
            />
          </section>
        </div>
      </div>
    </aside>
  )
}
