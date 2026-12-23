import useRidge from '../scene/useRidge'
import s from './GateScene.module.css'

// A land of its own, the same for everybody: whoever is standing outside has not been
// let in yet, so it is made of nothing of theirs and says nothing about what is inside.
const pile = (from, step, n) => Array.from({ length: n }, (_, i) => +(from + i * step + ((i * 7) % 5) * 0.03).toFixed(3))
const ROWS = [
  { id: 'far', name: '', z: 0.6, xs: pile(2.1, 0.13, 13) },
  { id: 'mid', name: '', z: 3.1, xs: pile(4.9, 0.11, 7) },
  { id: 'near', name: '', z: 5.4, xs: pile(7.2, 0.1, 15) },
].map(r => ({ ...r, mid: r.xs[r.xs.length >> 1] }))
const GATE = { key: 'gate/1', land: { rows: ROWS, months: [], x: () => 0 } }
const LOOK = { at: 0.8, zoom: 1.25 }

/** The way in: a word, a sentence and a field, over a land that belongs to nobody. */
export default function GateScene({ lang, title, hint, corner, children }) {
  const { host, svg, tags } = useRidge({ given: GATE, mode: 'bare', look: LOOK, selected: 'near' })
  return (
    <main className={s.gate} lang={lang} data-scene-root>
      <div className={s.canvas} ref={host} aria-hidden="true" />
      <svg ref={svg} style={{ display: 'none' }} />
      <div ref={tags} hidden />
      <div className={s.shade} />
      <b className={s.brand}>Shard</b>
      {corner && <div className={s.corner}>{corner}</div>}
      <div className={s.way}>
        <h1 data-keep>{title}</h1>
        {hint && <p data-keep>{hint}</p>}
        {children}
      </div>
    </main>
  )
}
