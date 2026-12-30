import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import RowName, { StopName } from './RowName'
import s from './Structure.module.css'

const f2 = n => +n.toFixed(2)
const tone = task => (task.late != null ? 'var(--late)' : task.failed ? 'var(--fail-ink)' : 'var(--ink)')

/** The most lines there are side by side, and for how many rows. */
function crowd(rows) {
  const most = new Map()
  for (const { path, tasks } of rows) if (path.length && tasks.length) { const was = most.get(path[0]) || [0, 0]; most.set(path[0], [was[0] + tasks.length, was[1] + 1]) }
  return [...most.values()].reduce((a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1])], [8, 1])
}

/**
 * How far apart the lines run, in whole pixels of the screen (`px` of ours each): a line
 * between two of them is drawn as both, and a bundle of those has no gaps left in it. Where
 * a pixel and a gap for every line is too much, only the rows' own lines are kept apart.
 */
function weave([lines, groups], room, px) {
  const each = Math.min(4, room / lines)
  if (each >= 2 * px - 1e-6) return { pitch: Math.floor(each / px + 1e-6) * px, apart: 0 }
  const close = Math.min(px, room / (lines + groups))
  return { pitch: close, apart: close }
}

/** How the lines leave the bundle at the side, one group of them for each row. */
function loom(rows, at, gutter, px, { pitch, apart }) {
  const thick = Math.max(px, Math.round(Math.min(1.1, pitch * 0.45) / px) * px)
  // The middle of a line of this thickness, so that both its sides are on the edge of a pixel.
  const on = (n, wide) => Math.round((n - wide / 2) / px) * px + wide / 2
  const strands = [], used = new Map()
  for (const row of rows) {
    const mid = at.rows.get(row.key), top = row.path.length ? at.stops.get(row.path[0]) : null, tip = gutter - 12, n = row.tasks.length
    if (mid == null || !n) continue
    const before = used.get(row.path[0]) || 0, room = Math.min(Math.max(pitch, 2), 28 / n), step = room < px ? room : Math.floor(room / px + 1e-6) * px
    const bold = Math.max(px, Math.min(Math.round(1.5 / px) * px, step - px))
    const first = on(mid - (n - 1) / 2 * step, bold), side = on(gutter - 22, thick) - before
    const paths = row.tasks.map((task, k) => {
      const y = first + k * step, x = side - k * pitch
      const d = top == null ? `M${gutter - 42} ${f2(y)}H${tip}` : `M${f2(x)} ${f2(top)}V${f2(y - 12)}C${f2(x)} ${f2(y - 3)} ${f2(x + 4)} ${f2(y)} ${f2(Math.min(tip - 5, x + 12))} ${f2(y)}H${tip}`
      return { d, end: `M${tip - 7} ${f2(y)}H${tip}`, tone: tone(task) }
    })
    if (top != null) used.set(row.path[0], before + n * pitch + apart)
    strands.push({ row, bold, d: paths.map(p => p.d).join(''), ends: ['var(--ink)', 'var(--fail-ink)', 'var(--late)'].map(color => ({ color, d: paths.filter(p => p.tone === color).map(p => p.end).join('') })).filter(x => x.d) })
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
  const most = useMemo(() => crowd(rows), [rows])
  // More than its usual room only where that gives every line a pixel and a gap.
  const sharp = most[0] * 2 * at.px + 26
  const gutter = Math.max(Math.min(92, Math.max(40, work.total * 2 + 26)), sharp <= at.width * 0.31 ? Math.ceil(sharp) : 0)
  const run = useMemo(() => weave(most, gutter - 26, at.px), [most, gutter, at.px])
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
  const dim = on => (lit && !on ? s.dim : '')
  return (
    <div className={s.map} ref={list} style={{ '--gut': `${gutter}px` }} data-tour="structure-map">
      <svg aria-hidden="true">
        {strands.map(({ row, d, ends, bold }) => (
          <g key={row.key} className={dim(lit?.way(row, row.path))}>
            <path d={d} stroke="var(--sc-top, #fff)" strokeOpacity={run.apart ? '.24' : '.45'} strokeWidth={f2(thick)} />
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
