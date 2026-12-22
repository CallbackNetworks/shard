import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import ActivityFeed from './ActivityFeed'
import s from '../../pages/Dashboard.module.css'
import { nodeHref } from '../../utils/nodeHref'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'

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
 * The state is translated (ADR-0174).
 */
function BriefingRow({ node, stateLabel, typeByKey }) {
  const href = node?.id ? nodeHref(node, typeByKey) : null
  const body = (
    <>
      <span>{node.title || node.name || node.description || node.id}</span>
      <em className={s.briefingState}>{stateLabel}</em>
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
              return (
                <BriefingRow
                  key={decision.id || index}
                  node={{ ...decision, type: decision.type || 'decision' }}
                  stateLabel={t(DECISION_STATE_KEY[state] || state)}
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
