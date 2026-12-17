import { useState } from 'react'
import ContourMap from '../charts/ContourMap'
import WindMap from '../charts/WindMap'
import TerrainChart from '../charts/TerrainChart'
import ShareStructureMap from './ShareStructureMap'
import ShareTreemap from './ShareTreemap'
import { useShareT } from './shareLang'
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
const WIND_BLEED = { top: 360, right: 170, bottom: 360, left: 900 }
// The cover is the whole first screen, so its weather is drawn at the same scale:
// storms large enough to read as systems, the air around them in broad currents.
const WIND_COVER = { size: 1.6, eddy: 2, spread: 1, edge: 1 }

export default function ShareMap({ payload, projects, analytics, bp, color, frameless = false, onPeek = null }) {
  const { t } = useShareT()
  const mobile = bp === 'mobile'
  const byProject = analytics?.by_project || []
  const mountains = mountainsOf(projects, byProject)
  const drawable = projects.filter(p => sizeOf(p) > 0)
  // Nothing has tasks, so there is no terrain to start on: start on the structure.
  const flat = !projects.some(p => (p.tasks || []).length > 0)
  const [open, setOpen] = useState(null)
  // The page's picture is a wind map; the terrain, which reads down to each task, is the
  // first thing in the Projects panel (ShareTerrain).
  const home = t('share.map.map')
  const shown = open ?? (flat ? ALL : null)

  // The ridgeline answers "when was each project busy" — a different question from the
  // terrain's "where does the work stand now", so it is a view of the same panel.
  const timeline = byProject.length > 0 && {
    key: 'timeline',
    label: t('share.map.timeline'),
    render: () => <TerrainChart series={byProject} weeks={mobile ? 13 : 26} width={mobile ? 380 : 720} />,
  }

  const slice = shown === ALL || shown == null
    ? payload
    // One project opened is that project's own picture: its owner is the page's header
    // already, and drawn here it is a node with one line to the only other one.
    : { ...payload, meta: { ...payload?.meta, scope: 'project' }, projects: (payload?.projects || []).filter(p => p.id === shown) }
  const openName = shown === ALL
    ? (drawable.length === 1 ? drawable[0].name : t('share.map.allProjects'))
    : drawable.find(p => p.id === shown)?.name

  const caption = t('share.map.windCaption')
  // In the header the row of project names is one more thing above the picture; it
  // appears once a structure is open.
  const showPicker = !frameless || shown != null

  return (
    // `kt-share-map-open`: an opened structure is read cell by cell, so the header keeps
    // it inside its column instead of letting it run under the copy as the wind does.
    <section className={shown == null ? s.root : `${s.root} kt-share-map-open`} aria-label={t('share.map.label')}>
      {showPicker && <div className={s.picker} aria-label={t('share.map.pickerLabel')}>
        {!flat && (
          <button type="button" className={s.pick} aria-pressed={shown == null} onClick={() => setOpen(null)}>
            {/* Named for the picture it returns to; the terrain has a "Map" view of its own. */}
            {shown == null ? home : t('share.map.back', { home })}
          </button>
        )}
        <span className={s.label}>{t('share.map.structureOf')}</span>
        {drawable.map(p => (
          <button key={p.id} type="button" className={s.pick} aria-pressed={shown === p.id} onClick={() => setOpen(p.id)}>
            {p.name}
          </button>
        ))}
        {(drawable.length > 1 || !flat) && (
          <button type="button" className={s.pick} aria-pressed={shown === ALL} onClick={() => setOpen(ALL)}>
            {t('share.map.allProjects')}
          </button>
        )}
      </div>}

      {shown == null ? (
        <div className={frameless ? s.bare : now.panel}>
          {!frameless && <div className={now.heading}>{caption}</div>}
          <WindMap
            projects={mountains}
            width={mobile ? 380 : 960}
            // A phone is portrait: the labels need height more than the storms need width.
            height={mobile ? 420 : 560}
            compact={mobile}
            // On the cover the weather runs out to the page's own edges (the hero clips
            // it), so it has no edge of its own anywhere on screen.
            bleed={frameless && !mobile ? WIND_BLEED : null}
            scale={frameless && !mobile ? WIND_COVER : null}
            extraViews={timeline ? [timeline] : []}
            caption={caption}
            actions={frameless && (
              <button type="button" className={s.pick} onClick={() => setOpen(ALL)}>
                {t('share.map.openStructure')}
              </button>
            )}
            onOpen={id => drawable.some(p => p.id === id) && (onPeek ? onPeek(id) : setOpen(id))}
          />
        </div>
      ) : shown === ALL && !flat ? (
        // Every project at once is the treemap: the relation graph drops tasks past its
        // cap when it holds many projects. A block opens that project's relations.
        <ShareTreemap projects={projects} bp={bp} onOpen={id => drawable.some(p => p.id === id) && setOpen(id)} />
      ) : (
        <ShareStructureMap key={shown} payload={slice} color={color} title={openName} />
      )}
    </section>
  )
}

/**
 * The terrain, as the first thing in the Projects panel. The wind map above says where
 * the weather is; this reads down a level — every task on its project's slopes, placed
 * by status — which is what a visitor who opened Projects came for. A summit opens that
 * project's card.
 */
export function ShareTerrain({ projects, analytics, bp, onOpen }) {
  const { t } = useShareT()
  if (!projects.some(p => (p.tasks || []).length > 0)) return null
  const mobile = bp === 'mobile'
  return (
    <figure className={s.terrain} aria-label={t('share.terrain.heading')}>
      <figcaption className={s.terrainCaption}>{t('share.terrain.caption')}</figcaption>
      <ContourMap
        projects={mountainsOf(projects, analytics?.by_project || [])}
        width={mobile ? 380 : 760}
        height={mobile ? 340 : 420}
        initialView="plan"
        onOpen={onOpen}
      />
    </figure>
  )
}
