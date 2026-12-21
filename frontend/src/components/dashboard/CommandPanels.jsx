import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { densityCount } from '../../utils/uiPrefs'
import { pickNextUp } from '../../utils/commandCenter'
import { DECISION_STATUS_COLORS } from '../../constants/theme'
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

function isTyping(target) {
  const tag = target?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable
}

/**
 * The one list on the Overview that names work (ADR-0173 → ADR-0174).
 *
 * Each open task gets at most one reason (`nextUpReason`), the queue is sorted by
 * it, and `pickNextUp` takes the visible rows with a quota per reason, so a failed
 * task is not buried under eighty overdue ones. Rows are real links — open in a
 * new tab, copy, hover for the URL — and `j`/`k` walk them from anywhere on the
 * page, because reaching the first row by Tab took forty presses.
 */
export function NextUp({ command }) {
  const { t } = useTranslation()
  const { nextUp, metrics } = command
  const listRef = useRef(null)
  const now = Date.now()
  const shown = pickNextUp(nextUp, densityCount(7))
  const quiet = metrics.open - nextUp.length

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (e.key !== 'j' && e.key !== 'k') return
      const rows = [...(listRef.current?.querySelectorAll('a') || [])]
      if (rows.length === 0) return
      const at = rows.indexOf(document.activeElement)
      const next = e.key === 'j'
        ? (at < 0 ? 0 : Math.min(rows.length - 1, at + 1))
        : (at < 0 ? 0 : Math.max(0, at - 1))
      e.preventDefault()
      rows[next].focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <section className={n.panel} aria-labelledby="next-up-title">
      <header className={n.header}>
        <h2 id="next-up-title" className={n.title}>{t('dashboard.nextUp')}</h2>
        <Link to="?tab=tasks&only=active" className={n.openLink}>
          {t('dashboard.openTasks', { count: metrics.open })}
          <ArrowRight size={12} aria-hidden="true" />
        </Link>
      </header>
      {shown.length === 0 ? (
        <p className={n.empty}>{t('dashboard.nextUpEmpty')}</p>
      ) : (
        <ol className={n.list} ref={listRef}>
          {shown.map(task => (
            <li key={`${task.projectId}-${task.id}`}>
              <Link to={taskHref(task)} className={n.row}>
                <span className={`${n.reason} ${n[task.reason] || ''}`}>{reasonLabel(task, t, now)}</span>
                <span className={n.taskTitle}>{task.title}</span>
                <span className={n.project}>{task.projectName}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {(nextUp.length > shown.length || quiet > 0) && (
        // Both numbers on this panel, reconciled in words (ADR-0174): the header
        // counts every open task, the list ranks the ones with a reason, and the
        // difference is work with no date, no failure and no urgency.
        <footer className={n.footer}>
          {nextUp.length > shown.length && (
            <Link to="?tab=tasks&only=next_up" className={n.footerLink}>
              {t('dashboard.nextUpMore', { shown: shown.length, count: nextUp.length })}
            </Link>
          )}
          {quiet > 0 && <span>{t('dashboard.nextUpQuiet', { count: quiet })}</span>}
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
 * The state is translated and, for a decision, drawn in the same chip colours the
 * decisions page uses for the same word (ADR-0174).
 */
function BriefingRow({ node, stateLabel, stateStyle, typeByKey }) {
  const href = node?.id ? nodeHref(node, typeByKey) : null
  const body = (
    <>
      <span>{node.title || node.name || node.description || node.id}</span>
      <em className={s.briefingState} style={stateStyle}>{stateLabel}</em>
    </>
  )
  return href ? (
    <Link to={href} className={`${s.briefingItem} ${s.briefingItemLink}`}>{body}</Link>
  ) : (
    <div className={s.briefingItem}>{body}</div>
  )
}

const GOAL_STATE_KEY = { active: 'goals.status.active', completed: 'goals.status.completed', cancelled: 'goals.status.cancelled' }
const DECISION_STATE_KEY = { proposed: 'decisions.proposed', accepted: 'decisions.accepted', deprecated: 'decisions.deprecated', superseded: 'decisions.superseded' }

/**
 * Goals and the decisions still waiting on the owner — the two things that stall
 * quietly if nobody looks. Its own widget (ADR-0174), first in the right column,
 * because the proposed decisions were clipped below the fold under the feed.
 */
export function Briefing({ command }) {
  const { t } = useTranslation()
  const typeByKey = useNodeTypeMap()
  const { briefing } = command

  return (
    <section className={s.opsPanel} aria-labelledby="briefing-title">
      <h2 id="briefing-title" className={s.opsPanelTitle}>{t('dashboard.briefing')}</h2>
      <div className={s.briefingGrid}>
        <section aria-labelledby="briefing-decisions">
          <h3 id="briefing-decisions" className={s.briefingHeading}>{t('nav.decisions')}</h3>
          <BriefingList
            items={briefing.pendingDecisions}
            empty={t('dashboard.noDecisionSignals')}
            renderItem={(decision, index) => {
              const state = decision.decision_status || 'proposed'
              const chip = DECISION_STATUS_COLORS[state]
              return (
                <BriefingRow
                  key={decision.id || index}
                  node={{ ...decision, type: decision.type || 'decision' }}
                  stateLabel={t(DECISION_STATE_KEY[state] || state)}
                  stateStyle={chip ? { color: chip.color, background: chip.bg, border: chip.border } : undefined}
                  typeByKey={typeByKey}
                />
              )
            }}
          />
        </section>
        <section aria-labelledby="briefing-goals">
          <h3 id="briefing-goals" className={s.briefingHeading}>{t('nav.goals')}</h3>
          <BriefingList
            items={briefing.activeGoals}
            empty={t('dashboard.noGoalSignals')}
            renderItem={(goal, index) => {
              const state = goal.status || 'active'
              return (
                <BriefingRow
                  key={goal.id || index}
                  node={{ ...goal, type: goal.type || 'goal' }}
                  stateLabel={t(GOAL_STATE_KEY[state] || state)}
                  typeByKey={typeByKey}
                />
              )
            }}
          />
        </section>
      </div>
    </section>
  )
}

export function LiveSignals({ command }) {
  const { t } = useTranslation()
  return (
    <section className={s.opsPanel} aria-labelledby="live-signals-title">
      <h2 id="live-signals-title" className={s.opsPanelTitle}>{t('dashboard.liveSignals')}</h2>
      <ActivityFeed activities={command.briefing.recentActivity} />
    </section>
  )
}
