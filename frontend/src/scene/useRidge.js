import { useEffect, useMemo, useRef, useState } from 'react'
import { planLand } from './terrain'
import { RidgeStage } from './RidgeStage'
import { stillNow } from '../hooks/useStillMotion'

const dayKey = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/**
 * Mounts a RidgeStage on the three refs it returns.
 *
 * `only` draws a single project's mountain, standing exactly where it stands in the
 * full range, so the one on its page is recognisably the one on the Overview.
 * `given` is a `{ land, key }` of its own, for a page with no work to draw from.
 */
export default function useRidge({ projects, given = null, only = null, mode, look = null, labels, selected, wide, onPick }) {
  const host = useRef(null), svg = useRef(null), tags = useRef(null), stage = useRef(null)
  const pick = useRef(onPick)
  pick.current = onPick
  const [ready, setReady] = useState(false)

  // The ground depends on the day and on when things were due, not on every field of
  // every task, so an edit to a title does not raise the mountains again.
  const plan = useMemo(() => {
    if (given) return given
    const now = new Date(), land = planLand(projects || [], now)
    if (only) land.rows = land.rows.filter(r => r.id === only)
    const shape = land.rows.map(r => `${r.z.toFixed(3)}:${r.xs.map(x => x.toFixed(3)).join(',')}`).join('|')
    return { land, key: `${dayKey(now)}/${land.basis}/${shape}` }
  }, [projects, only, given])

  useEffect(() => {
    if (!host.current) return undefined
    const s = new RidgeStage({
      host: host.current, svg: svg.current, tags: tags.current, mode, look, still: stillNow(),
      onPick: (...a) => pick.current?.(...a), onReady: () => setReady(true),
    })
    stage.current = s
    // Lets the rail drop its background: it is lettering over the picture here.
    document.documentElement.setAttribute('data-scene', 'on')
    return () => { document.documentElement.removeAttribute('data-scene'); s.destroy(); stage.current = null }
    // `look` is a constant of the page that asks for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  useEffect(() => { stage.current?.setLabels(labels || {}) }, [labels])
  useEffect(() => { stage.current?.select(selected, { wide }) }, [selected, wide])
  const { key } = plan
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the land's identity
  useEffect(() => { stage.current?.setLand(plan.land, key) }, [key, mode])

  return { host, svg, tags, stage, ready, land: plan.land }
}
