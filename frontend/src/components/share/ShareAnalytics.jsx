import ActivityStrip from '../charts/ActivityStrip'
import TerrainChart from '../charts/TerrainChart'
import StatusFlow from '../charts/StatusFlow'
import BurndownChart from '../charts/BurndownChart'
import VelocityChart from '../charts/VelocityChart'
import now from './SharePanel.module.css'
import s from './ShareAnalytics.module.css'
import { useShareT } from './shareLang'

// A chart earns its panel by showing a change. A status trend whose 30 days are all
// the same day, a burndown whose line never moved, a velocity of one cycle: each is
// a flat line that only looks like information.
function charted(a) {
  const { heatmap = [], status_trend: trend = [], burndown = [], velocity = [] } = a || {}
  const key = d => `${d.todo}/${d.in_progress}/${d.done}/${d.failed}`
  return {
    heatmap: heatmap.some(d => d.count > 0) ? heatmap : [],
    trend: trend.some(d => key(d) !== key(trend[0])) ? trend : [],
    burndown: burndown.filter(b => b.days.length >= 3 && b.days.some(d => d.remaining !== b.days[0].remaining)),
    velocity: velocity.filter(v => v.cycles.length >= 2),
    timeline: (a?.by_project || []).filter(p => (p.days || []).some(d => d.count > 0)),
  }
}

// The section and its nav entry share one condition, so the entry never points at
// nothing.
export function hasAnalytics(a) {
  if (!a) return false
  const c = charted(a)
  return c.heatmap.length > 0 || c.trend.length > 0 || c.burndown.length > 0 || c.velocity.length > 0 || c.timeline.length > 0
}

function Panel({ title, sub, wide, children }) {
  return (
    <div className={wide ? `${now.panel} ${s.wide}` : now.panel}>
      <div className={now.heading}>{title}{sub != null && <b>{sub}</b>}</div>
      {children}
    </div>
  )
}

// The analytics page's charts, drawn from the share payload rather than fetched:
// a guest has no session, and the numbers come from the same service either way.
export default function ShareAnalytics({ analytics, bp }) {
  const { t } = useShareT()
  const mobile = bp === 'mobile'
  const { heatmap, trend, burndown, velocity, timeline } = charted(analytics)
  const yearTotal = heatmap.reduce((n, d) => n + d.count, 0)

  return (
    <section className={s.grid} aria-label={t('share.analytics.label')}>
      {heatmap.length > 0 && (
        <Panel title={t('share.analytics.activity')} sub={yearTotal} wide>
          <ActivityStrip data={heatmap} width={mobile ? 380 : 720} />
        </Panel>
      )}

      {timeline.length > 1 && (
        <Panel title={t('share.map.timeline')} wide>
          <TerrainChart series={timeline} weeks={mobile ? 13 : 26} width={mobile ? 380 : 720} />
        </Panel>
      )}

      {trend.length > 0 && (
        <Panel title={t('share.analytics.statusFlow')} wide>
          <StatusFlow data={trend} width={mobile ? 380 : 720} />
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
    </section>
  )
}
