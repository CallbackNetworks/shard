import { useState } from 'react'
import ContourMap from '../charts/ContourMap'
import RadarMap from '../charts/RadarMap'
import TerrainChart from '../charts/TerrainChart'
import ShareStructureMap from './ShareStructureMap'
import now from './ShareNow.module.css'
import s from './ShareMap.module.css'

const DAY = 86400000
const ALL = 'all'

const sizeOf = p => (p.tasks?.length || 0) + (p.decisions?.length || 0)

// The section and its nav entry share one condition, so the entry never points at
// nothing: something to put on the terrain or to draw as a structure.
export function hasMap(projects = []) {
  return projects.some(p => sizeOf(p) > 0)
}

// A mountain per project, from the per-project daily series: its brightness the last
// 30 days of activity, its position on the ground how long since the last.
export function mountainsOf(projects, byProject, today = Date.now()) {
  const ageOf = d => Math.max(0, Math.floor((today - new Date(`${d.date}T12:00:00`).getTime()) / DAY))
  return projects.map(p => {
    const days = (byProject.find(b => b.id === p.id)?.days || []).filter(d => d.count > 0)
    return {
      id: p.id,
      name: p.name,
      tasks: p.tasks || [],
      heat: days.filter(d => ageOf(d) < 30).reduce((n, d) => n + d.count, 0),
      lastActive: days.length ? Math.min(...days.map(ageOf)) : null,
    }
  })
}

/**
 * The shared work as one place, seen at two distances. The terrain is the overview —
 * how much work each project holds, how much is open, how lately it moved — and it
 * scales to many projects. The structure is the close-up — what holds what, what waits
 * on what, which decision governs which task — and it reads well for one project and
 * badly for many, where its task cap starts dropping work. So the structure opens on
 * one project, chosen from the terrain, and the whole-share structure stays one click
 * away for an identity share.
 */
export default function ShareMap({ payload, projects, analytics, bp, color, frameless = false, onPeek = null }) {
  const mobile = bp === 'mobile'
  const byProject = analytics?.by_project || []
  const mountains = mountainsOf(projects, byProject)
  const drawable = projects.filter(p => sizeOf(p) > 0)
  // Nothing has tasks, so there is no terrain to start on: start on the structure.
  const flat = !projects.some(p => (p.tasks || []).length > 0)
  const [open, setOpen] = useState(null)
  // In the header the row of project names is one more thing above the picture, and a
  // summit already opens its project. It stays one click away, because a project that
  // holds only decisions has no summit to click.
  const [picking, setPicking] = useState(false)
  const asked = new URLSearchParams(window.location.search).get('radar')
  const radarLook = frameless && ['cloud', 'soft', 'scope', 'iso'].includes(asked) ? asked : null
  const shown = open ?? (flat ? ALL : null)

  // The ridgeline answers "when was each project busy" — a different question from the
  // terrain's "where does the work stand now", so it is a view of the same panel.
  const timeline = byProject.length > 0 && {
    key: 'timeline',
    label: 'Timeline',
    render: () => <TerrainChart series={byProject} weeks={mobile ? 13 : 26} width={mobile ? 380 : 720} />,
  }

  const slice = shown === ALL || shown == null
    ? payload
    // One project opened is that project's own picture: its owner is the page's header
    // already, and drawn here it is a node with one line to the only other one.
    : { ...payload, meta: { ...payload?.meta, scope: 'project' }, projects: (payload?.projects || []).filter(p => p.id === shown) }
  const openName = shown === ALL
    ? (drawable.length === 1 ? drawable[0].name : 'All projects')
    : drawable.find(p => p.id === shown)?.name

  const caption = 'Terrain · width = all tasks, height = open, brightness = last 30 days'
  const showPicker = !frameless || shown != null || picking

  return (
    <section className={s.root} aria-label="Map">
      {showPicker && <div className={s.picker} aria-label="Open a project's structure">
        {!flat && (
          <button type="button" className={s.pick} aria-pressed={shown == null} onClick={() => setOpen(null)}>
            {shown == null ? 'Terrain' : '← Terrain'}
          </button>
        )}
        <span className={s.label}>Structure of</span>
        {drawable.map(p => (
          <button key={p.id} type="button" className={s.pick} aria-pressed={shown === p.id} onClick={() => setOpen(p.id)}>
            {p.name}
          </button>
        ))}
        {drawable.length > 1 && (
          <button type="button" className={s.pick} aria-pressed={shown === ALL} onClick={() => setOpen(ALL)}>
            All projects
          </button>
        )}
      </div>}

      {shown == null ? (
        <div className={frameless ? s.bare : now.panel}>
          {!frameless && <div className={now.heading}>{caption}</div>}
          {radarLook ? (
            // Projects as weather cells on a radar scope. Being tried out: it appears only
            // when the link asks for it with ?radar=soft|scope|iso, so a visitor holding
            // an ordinary link still sees the terrain while one look is chosen.
            <RadarMap
              look={radarLook}
              projects={mountains}
              width={mobile ? 380 : 960}
              height={mobile ? 340 : 560}
              extraViews={timeline ? [timeline] : []}
              caption="Radar · size = all tasks, intensity = how much is still open, range = how long since it moved"
              actions={!picking && (
                <button type="button" className={s.pick} onClick={() => setPicking(true)}>
                  Open a structure
                </button>
              )}
              onOpen={id => drawable.some(p => p.id === id) && (onPeek ? onPeek(id) : setOpen(id))}
            />
          ) : (
            <ContourMap
              projects={mountains}
              width={mobile ? 380 : frameless ? 960 : 720}
              height={mobile ? 340 : frameless ? 560 : 420}
              extraViews={timeline ? [timeline] : []}
              compact={frameless}
              // As the page's picture the terrain is read from above: rings around each
              // summit. The tilted view is one click away.
              initialView={frameless ? 'plan' : 'relief'}
              caption={caption}
              actions={frameless && !picking && (
                <button type="button" className={s.pick} onClick={() => setPicking(true)}>
                  Open a structure
                </button>
              )}
              // Where the page has a panel for a project, a summit opens that: the figures
              // and the task list first, and the structure one step further in.
              onOpen={id => drawable.some(p => p.id === id) && (onPeek ? onPeek(id) : setOpen(id))}
            />
          )}
        </div>
      ) : (
        <ShareStructureMap key={shown} payload={slice} color={color} title={openName} />
      )}
    </section>
  )
}
