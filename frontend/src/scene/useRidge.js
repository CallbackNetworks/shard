import { useEffect, useMemo, useRef, useState } from 'react'
import { planLand } from './terrain'
import { RidgeStage, warmLand } from './RidgeStage'
import { stillNow } from '../hooks/useStillMotion'

const dayKey = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/** A land, and the name it is kept under: the day, and where everything on it stands. */
export function named(land, now = new Date()) {
  const shape = land.rows.map(r => `${r.z.toFixed(3)}:${r.xs.map(x => x.toFixed(3)).join(',')}`).join('|')
  return { land, key: `${dayKey(now)}/${land.basis}/${shape}` }
}

/** The ground some projects stand on today, and the name it is kept under. */
export function landFor(projects, only = null, now = new Date()) {
  const land = planLand(projects || [], now)
  if (only) land.rows = land.rows.filter(r => r.id === only)
  return named(land, now)
}

/** Raises the mountains of `ids` one after another, once the first picture is up. */
export function useWarmLands(projects, ids, ready) {
  const list = ids.join(',')
  useEffect(() => {
    if (!ready || !list) return undefined
    let current = null, stopped = false
    const run = async () => {
      for (const id of list.split(',')) {
        if (stopped) return
        const { land, key } = landFor(projects, id)
        current = warmLand(land, key)
        await current.done
      }
    }
    run()
    return () => { stopped = true; current?.cancel() }
  }, [projects, list, ready])
}

/**
 * Mounts a RidgeStage on the three refs it returns.
 *
 * `only` draws a single project's mountain, standing exactly where it stands in the
 * full range, so the one on its page is recognisably the one on the Overview.
 * `given` is a `{ land, key }` of its own, for a page with no work to draw from.
 * `cover` is how many pixels of the picture's right side a panel stands over.
 */
export default function useRidge({ projects, given = null, only = null, mode, look = null, labels, selected, wide, cover = 0, onPick }) {
  const host = useRef(null), svg = useRef(null), tags = useRef(null), stage = useRef(null)
  const pick = useRef(onPick)
  pick.current = onPick
  // The key of the land on screen: a page that cuts between lands can hide the old one
  // until the new one is up.
  const [ready, setReady] = useState(null)

  // The ground depends on the day and on when things were due, not on every field of
  // every task, so an edit to a title does not raise the mountains again.
  const plan = useMemo(() => {
    return given || landFor(projects, only)
  }, [projects, only, given])

  useEffect(() => {
    if (!host.current) return undefined
    const s = new RidgeStage({
      host: host.current, svg: svg.current, tags: tags.current, mode, look, still: stillNow(),
      onPick: (...a) => pick.current?.(...a), onReady: setReady,
    })
    stage.current = s
    // Lets the rail drop its background: it is lettering over the picture here.
    document.documentElement.setAttribute('data-scene', 'on')
    return () => { document.documentElement.removeAttribute('data-scene'); s.destroy(); stage.current = null }
    // `look` is kept up by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  useEffect(() => { stage.current?.setLook(look) }, [look])
  useEffect(() => { stage.current?.setLabels(labels || {}) }, [labels])
  useEffect(() => { stage.current?.setCover(cover) }, [cover, mode])
  useEffect(() => { stage.current?.select(selected, { wide }) }, [selected, wide])
  const { key } = plan
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the land's identity
  useEffect(() => { stage.current?.setLand(plan.land, key) }, [key, mode])

  return { host, svg, tags, stage, ready: !!ready, current: ready === plan.key, land: plan.land }
}
