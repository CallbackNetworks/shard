import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import RowName, { StopName } from './RowName'
import s from './Structure.module.css'

const f2 = n => +n.toFixed(2)
const tone = task => (task.late != null ? 'var(--late)' : task.failed ? 'var(--fail-ink)' : 'var(--ink)')

/** How many lines each row sends into the bundle it belongs to, one list for each bundle. */
function bundles(rows) {
  const all = new Map()
  for (const { path, tasks } of rows) if (path.length && tasks.length) all.set(path[0], [...(all.get(path[0]) || []), tasks.length])
  return [...all.values()]
}

/**
 * How far apart the lines run, in whole pixels of the screen: a line between two of them is
 * drawn as both, and a bundle of those has no gaps left in it. Where a pixel and a gap for
 * every line is too much, a row's lines share a band (`share` of a pixel for each line) and
 * only the bands are kept apart.
 */
function weave(all, room) {
  const most = Math.max(8, ...all.map(ns => ns.reduce((a, b) => a + b, 0)))
  if (room >= most * 2) return { pitch: Math.floor(room / most), share: 0, apart: 0, fit: 1 }
  const wide = (share, apart) => Math.max(...all.map(ns => ns.reduce((sum, n) => sum + Math.max(1, Math.floor(n * share)) + apart, 0)))
  for (const apart of [1, 0]) for (let share = 1; share > 0.02; share -= 0.02) if (wide(share, apart) <= room) return { pitch: 1, share, apart, fit: 1 }
  // More rows than there are pixels: some of them share one.
  return { pitch: 1, share: 0.01, apart: 0, fit: room / Math.max(...all.map(ns => ns.length)) }
}

/**
 * A row's lines where there is no gap between them on their way to the names: one shape, as
 * so many curves side by side show ribs. It starts at `from`, or where the lines end.
 */
function sheet(first, last, tip, half, from) {
  const l = last.x - half, r = first.x + half, b = last.y + half, t = first.y - half, turn = x => Math.min(tip - 5, x + 12)
  return `M${f2(l)} ${f2(from ?? b - 12)}V${f2(b - 12)}C${f2(l)} ${f2(b - 3)} ${f2(l + 4)} ${f2(b)} ${f2(turn(l))} ${f2(b)}H${tip}V${f2(t)}H${f2(turn(r))}C${f2(r + 4)} ${f2(t)} ${f2(r)} ${f2(t - 3)} ${f2(r)} ${f2(t - 12)}${from == null ? '' : `V${f2(from)}`}Z`
}

/** How the lines leave the bundle at the side, one group of them for each row. */
function loom(rows, at, gutter, px, { pitch: apiece, share, apart, fit }) {
  const pitch = Math.min(apiece, Math.floor(4 / px)) * px
  const thick = Math.max(px, Math.round(Math.min(1.1, pitch * 0.45) / px) * px)
  // The middle of a line of this thickness, so that both its sides are on the edge of a pixel.
  const on = (n, wide) => Math.round((n - wide / 2) / px) * px + wide / 2
  const strands = [], used = new Map()
  for (const row of rows) {
    const mid = at.rows.get(row.key), top = row.path.length ? at.stops.get(row.path[0]) : null, tip = gutter - 12, n = row.tasks.length
    if (mid == null || !n) continue
    const before = used.get(row.path[0]) || 0, band = share ? Math.max(1, Math.floor(n * share)) : n, room = Math.min(Math.max(pitch, 2), 28 / n), step = room < px ? room : Math.floor(room / px + 1e-6) * px
    const bold = Math.max(px, Math.min(Math.round(1.5 / px) * px, step - px))
    const first = on(mid - (n - 1) / 2 * step, bold), side = on(gutter - 22, thick) - Math.floor(before * fit) * px
    const paths = row.tasks.map((task, k) => {
      const y = first + (step < px ? Math.floor(k * step / px) * px : k * step), x = side - (share ? Math.floor(k * band / n) * px : k * pitch)
      const d = top == null ? `M${gutter - 42} ${f2(y)}H${tip}` : `M${f2(x)} ${f2(y - 12)}C${f2(x)} ${f2(y - 3)} ${f2(x + 4)} ${f2(y)} ${f2(Math.min(tip - 5, x + 12))} ${f2(y)}H${tip}`
      return { x, y, d, stem: top == null ? '' : `M${f2(x)} ${f2(top)}V${f2(y - 12)}`, end: `M${tip - 7} ${f2(y)}H${tip}`, tone: tone(task) }
    })
    if (top != null) used.set(row.path[0], before + (share ? band + apart : n * pitch / px))
    // Lines on the same pixels are drawn once: twice, they would stand out from the rest.
    const once = (some, way) => some.filter((p, k) => p[way] !== some[k + 1]?.[way])
    const full = step < 2 * px - 1e-6 && top != null
    strands.push({
      row, bold,
      sheet: full ? sheet(paths[0], paths.at(-1), tip, px / 2, share ? top : null) : '',
      stem: full && share ? '' : once(paths, 'x').map(p => p.stem).join(''),
      d: full ? '' : once(paths, 'y').map(p => p.d).join(''),
      ends: ['var(--ink)', 'var(--fail-ink)', 'var(--late)'].map(color => ({ color, d: once(paths.filter(p => p.tone === color), 'y').map(p => p.end).join('') })).filter(x => x.d),
    })
  }
  return { strands, thick }
}

/**
 * The same picture where there is no room for one: a list, with the lines running down the
 * side and leaving the bundle at the row they belong to. The rows are set by the browser,
 * so where they landed is read back before the lines are drawn. `unit` says in words what
 * the number on a stop counts, for a reader who has not seen the picture (a share page).
 */
export default function WhereList({ rows, work, lit, chosen, copy, unit = false, onPick, onOpen }) {
  const { t } = useTranslation()
  const list = useRef(null)
  const [at, setAt] = useState({ rows: new Map(), stops: new Map(), width: 0, px: 1 })
  const all = useMemo(() => bundles(rows), [rows])
  // More than its usual room only where that gives every line a pixel and a gap.
  const sharp = Math.max(8, ...all.map(ns => ns.reduce((a, b) => a + b, 0))) * 2 * at.px + 26
  const gutter = Math.max(Math.min(92, Math.max(40, work.total * 2 + 26)), sharp <= at.width * 0.31 ? Math.ceil(sharp) : 0)
  const run = useMemo(() => weave(all, Math.floor((gutter - 26) / at.px + 1e-6)), [all, gutter, at.px])
  useLayoutEffect(() => {
    const el = list.current
    const read = () => {
      const { top, width } = el.getBoundingClientRect(), next = { rows: new Map(), stops: new Map(), width, px: 1 / (window.devicePixelRatio || 1) }
      el.querySelectorAll('[data-row]').forEach(x => next.rows.set(x.dataset.row, x.getBoundingClientRect().top - top + 22))
      el.querySelectorAll('[data-top]').forEach(x => next.stops.set(x.dataset.top, x.getBoundingClientRect().top - top + 32))
      const same = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v)
      setAt(was => (same(was.rows, next.rows) && same(was.stops, next.stops) && was.width === next.width && was.px === next.px ? was : next))
    }
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [rows, gutter])
  const { strands, thick } = useMemo(() => loom(rows, at, gutter, at.px, run), [rows, at, gutter, run])
  // Side by side with no gap they are a surface, and a surface is quieter than a line.
  const ink = (row, solid) => (!solid ? '.4' : lit?.way(row, row.path) ? '.28' : '.15')
  const dim = on => (lit && !on ? s.dim : '')
  return (
    <div className={s.map} ref={list} style={{ '--gut': `${gutter}px` }} data-tour="structure-map">
      <svg aria-hidden="true">
        {strands.map(({ row, sheet, stem, d, ends, bold }) => (
          <g key={row.key} className={dim(lit?.way(row, row.path))}>
            {sheet && <path d={sheet} style={{ fill: 'var(--sc-top, #fff)' }} fillOpacity={ink(row, true)} />}
            {stem && <path d={stem} stroke="var(--sc-top, #fff)" strokeOpacity={ink(row, run.share)} strokeWidth={f2(thick)} />}
            {d && <path d={d} stroke="var(--sc-top, #fff)" strokeOpacity={run.share ? '.3' : '.4'} strokeWidth={f2(thick)} />}
            {ends.map(end => <path key={end.color} d={end.d} stroke={end.color} strokeWidth={f2(bold)} />)}
          </g>
        ))}
      </svg>
      {rows.map((row, i) => (
        <Fragment key={row.key}>
          {row.stops.map(stop => (
            <button
              key={stop.key} type="button" className={`${s.at} ${s.stop} ${dim(lit?.stops.has(stop.id) || (lit?.station && row.path.indexOf(lit.id) >= 0 && row.path.indexOf(lit.id) < row.path.indexOf(stop.id)))}`} data-id={stop.id} data-top={stop.id === row.path[0] ? stop.id : undefined}
              aria-pressed={chosen === stop.id} onClick={e => onPick(stop.id, e.currentTarget)}
            ><StopName id={stop.id} work={work} unit={unit} /></button>
          ))}
          {row.loose && !rows[i - 1]?.loose && <span className={`${s.at} ${s.stop} ${s.none}`}><b>{t('hierarchy.noOwner')}</b></span>}
          <button
            type="button" data-row={row.key} className={`${s.at} ${dim(lit?.row(row))} ${row.tasks.length || row.row?.failed ? '' : s.idle}`}
            {...(row.fold ? { 'data-open': row.path.at(-1) || 'loose', 'aria-expanded': false, onClick: e => onOpen(row, e.currentTarget) } : { 'data-id': row.row.id, 'data-copy': row.copy, 'aria-pressed': chosen === row.row.id && copy === row.copy, onClick: e => onPick(row.row.id, e.currentTarget, row.copy) })}
          ><RowName row={row} work={work} told /></button>
        </Fragment>
      ))}
    </div>
  )
}
