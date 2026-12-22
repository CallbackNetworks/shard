import { useState } from 'react'
import ShareStructureMap from './ShareStructureMap'
import ShareTreemap from './ShareTreemap'
import { useShareT } from './shareLang'
import s from './ShareMap.module.css'

const ALL = 'all'

const sizeOf = p => (p.tasks?.length || 0) + (p.decisions?.length || 0)

// The section and its nav entry share one condition, so the entry never points at
// nothing.
export function hasMap(projects = []) {
  return projects.some(p => sizeOf(p) > 0)
}

/**
 * What holds what, what waits on what, which decision governs which task. It reads well
 * for one project and badly for many, where its task cap starts dropping work, so a
 * share of several opens on the treemap and one project's relations are a click away.
 */
export default function ShareMap({ payload, projects, bp, color }) {
  const { t } = useShareT()
  const drawable = projects.filter(p => sizeOf(p) > 0)
  const [open, setOpen] = useState(null)
  const shown = open ?? (drawable.length === 1 ? drawable[0].id : ALL)

  const slice = shown === ALL
    ? payload
    // One project opened is that project's own picture: its owner is the page's header
    // already, and drawn here it is a node with one line to the only other one.
    : { ...payload, meta: { ...payload?.meta, scope: 'project' }, projects: (payload?.projects || []).filter(p => p.id === shown) }
  const openName = shown === ALL
    ? (drawable.length === 1 ? drawable[0].name : t('share.map.allProjects'))
    : drawable.find(p => p.id === shown)?.name

  return (
    <section className={s.root} aria-label={t('share.map.label')}>
      {drawable.length > 1 && (
        <div className={s.picker} aria-label={t('share.map.pickerLabel')}>
          <button type="button" className={s.pick} aria-pressed={shown === ALL} onClick={() => setOpen(ALL)}>
            {t('share.map.allProjects')}
          </button>
          {drawable.map(p => (
            <button key={p.id} type="button" className={s.pick} aria-pressed={shown === p.id} onClick={() => setOpen(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
      )}
      {shown === ALL
        ? <ShareTreemap projects={projects} bp={bp} onOpen={id => drawable.some(p => p.id === id) && setOpen(id)} />
        : <ShareStructureMap key={shown} payload={slice} color={color} title={openName} />}
    </section>
  )
}
