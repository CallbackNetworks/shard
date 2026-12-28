import ActivityStrip from '../charts/ActivityStrip'
import BurndownChart from '../charts/BurndownChart'
import VelocityChart from '../charts/VelocityChart'
import ProjectWeeks from './ProjectWeeks'
import SharePile from './SharePile'
import { hasPile } from '../../utils/workHistory'
import { projectWeeks } from '../../utils/projectWeeks'
import now from './SharePanel.module.css'
import s from './ShareAnalytics.module.css'
import { useShareT } from './shareLang'

// A chart earns its panel by showing a change. A pile nothing was added to or taken
// from, a burndown whose line never moved, a velocity of one cycle: each is
// a flat line that only looks like information.
function charted(a) {
  const { heatmap = [], burndown = [], velocity = [] } = a || {}
  const pile = a?.pile && hasPile(a.pile) && a.pile.weeks.some(w => w.came_in || w.finished || w.failed) ? a.pile : null
  // The rows start where the pile does, or two lines of months would disagree.
  const count = pile?.weeks.length
  return {
    heatmap: heatmap.some(d => d.count > 0) ? heatmap : [],
    pile, count,
    burndown: burndown.filter(b => b.days.length >= 3 && b.days.some(d => d.remaining !== b.days[0].remaining)),
    velocity: velocity.filter(v => v.cycles.length >= 2),
    // One project's weeks are the strip's.
    projects: projectWeeks(a?.by_project || [], Date.now(), count).rows.length > 1 ? a.by_project : [],
  }
}

// The section and its nav entry share one condition, so the entry never points at
// nothing.
export function hasAnalytics(a) {
  if (!a) return false
  const c = charted(a)
  return c.pile != null || c.heatmap.length > 0 || c.burndown.length > 0 || c.velocity.length > 0
}

function Panel({ title, wide, children }) {
  return (
    <div className={wide ? `${now.panel} ${s.wide}` : now.panel}>
      <h3 className={`${now.heading} ${s.title}`}>{title}</h3>
      {children}
    </div>
  )
}

// The analytics page's charts, drawn from the share payload rather than fetched:
// a guest has no session, and the numbers come from the same service either way.
export default function ShareAnalytics({ analytics, bp }) {
  const { t } = useShareT()
  const mobile = bp === 'mobile'
  const { heatmap, pile, count, burndown, velocity, projects } = charted(analytics)

  return (
    <div className={s.grid}>
      {pile && (
        <Panel title={t('share.analytics.pile')} wide>
          <SharePile pile={pile} narrow={mobile} />
        </Panel>
      )}

      {projects.length > 0 && (
        <Panel title={t('share.analytics.projects')} wide>
          <ProjectWeeks projects={projects} count={count} narrow={mobile} />
        </Panel>
      )}

      {heatmap.length > 0 && (
        <Panel title={t('share.analytics.activity')} wide>
          <ActivityStrip data={heatmap} width={mobile ? 380 : 720} />
        </Panel>
      )}

      {burndown.map(b => (
        <Panel key={`${b.project}-${b.cycle}`} title={t('share.analytics.burndown', { project: b.project, cycle: b.cycle })}>
          <BurndownChart data={b.days} />
        </Panel>
      ))}

      {velocity.map(v => (
        <Panel key={v.project} title={t('share.analytics.velocity', { project: v.project })}>
          <VelocityChart data={v.cycles} />
        </Panel>
      ))}
    </div>
  )
}
