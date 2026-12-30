import ActivityStrip from '../charts/ActivityStrip'
import ProjectWeeks from './ProjectWeeks'
import SharePile from './SharePile'
import ShareSprints from './ShareSprints'
import { hasPile } from '../../utils/workHistory'
import { readSprint, sprintOrder } from '../../utils/sprint'
import { projectWeeks } from '../../utils/projectWeeks'
import now from './SharePanel.module.css'
import s from './ShareAnalytics.module.css'
import { useShareT } from './shareLang'

// A project's sprints: the one under way, and the ones before it once there is something
// to hold them against.
function sprintRows(sprints, velocity) {
  const current = new Map(sprints.map(c => [c.id, { ...c, read: readSprint(c) }]))
  const past = new Map(velocity.map(v => [v.id, v]))
  return [...new Set([...current.keys(), ...past.keys()])]
    .map(id => ({ id, project: (current.get(id) || past.get(id)).project, current: current.get(id), past: past.get(id)?.cycles || [] }))
    .filter(r => r.current || r.past.length > 1)
    .sort((a, b) => sprintOrder(a.current?.read, b.current?.read))
}

// A chart earns its panel by showing a change: a pile nothing was added to or taken from
// is a flat line that only looks like information.
function charted(a) {
  const { heatmap = [], sprints = [], velocity = [] } = a || {}
  const pile = a?.pile && hasPile(a.pile) && a.pile.weeks.some(w => w.came_in || w.finished || w.failed) ? a.pile : null
  // The rows start where the pile does, or two lines of months would disagree.
  const count = pile?.weeks.length
  return {
    heatmap: heatmap.some(d => d.count > 0) ? heatmap : [],
    pile, count,
    sprints: sprintRows(sprints, velocity),
    // One project's weeks are the strip's.
    projects: projectWeeks(a?.by_project || [], Date.now(), count).rows.length > 1 ? a.by_project : [],
  }
}

// The section and its nav entry share one condition, so the entry never points at
// nothing.
export function hasAnalytics(a) {
  if (!a) return false
  const c = charted(a)
  return c.pile != null || c.heatmap.length > 0 || c.sprints.length > 0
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
// `reach` fetches a day of Activity's list where it has to, and `onDay` goes to it;
// `back` is the day a reader comes back from.
export default function ShareAnalytics({ analytics, bp, reach, onDay, back, onBack }) {
  const { t } = useShareT()
  const mobile = bp === 'mobile'
  const { heatmap, pile, count, sprints, projects } = charted(analytics)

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
          <ActivityStrip data={heatmap} width={mobile ? 380 : 720} reach={reach} onDay={onDay} back={back} onBack={onBack} />
        </Panel>
      )}

      {sprints.length > 0 && (
        <Panel title={t('share.analytics.sprints')} wide>
          <ShareSprints rows={sprints} narrow={mobile} />
        </Panel>
      )}
    </div>
  )
}
