import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import RowName, { StopName } from './RowName'
import s from './Structure.module.css'

const f1 = n => n.toFixed(1)
const tone = task => (task.late != null ? 'var(--late)' : task.failed ? 'var(--fail-ink)' : 'var(--ink)')

/** How the lines leave the bundle at the side, one group of them for each row. */
function loom(rows, at, gutter, pitch) {
  const strands = [], used = new Map()
  for (const row of rows) {
    const mid = at.rows.get(row.key), top = row.path.length ? at.stops.get(row.path[0]) : null, tip = gutter - 12, n = row.tasks.length
    if (mid == null || !n) continue
    const before = used.get(row.path[0]) || 0, step = Math.min(pitch, 28 / n)
    const paths = row.tasks.map((task, k) => {
      const y = mid + (k - (n - 1) / 2) * step, x = gutter - 22 - (before + k) * pitch
      const d = top == null ? `M${gutter - 42} ${f1(y)}H${tip}` : `M${f1(x)} ${f1(top)}V${f1(y - 12)}C${f1(x)} ${f1(y - 3)} ${f1(x + 4)} ${f1(y)} ${f1(Math.min(tip - 5, x + 12))} ${f1(y)}H${tip}`
      return { d, end: `M${tip - 7} ${f1(y)}H${tip}`, tone: tone(task) }
    })
    if (top != null) used.set(row.path[0], before + n)
    strands.push({ row, d: paths.map(p => p.d).join(''), ends: ['var(--ink)', 'var(--fail-ink)', 'var(--late)'].map(color => ({ color, d: paths.filter(p => p.tone === color).map(p => p.end).join('') })).filter(x => x.d) })
  }
  return strands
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
  const [at, setAt] = useState({ rows: new Map(), stops: new Map() })
  const gutter = Math.min(92, Math.max(40, work.total * 2 + 26))
  const pitch = useMemo(() => {
    const most = new Map()
    for (const row of rows) if (row.path.length) most.set(row.path[0], (most.get(row.path[0]) || 0) + row.tasks.length)
    return Math.min(4, (gutter - 26) / Math.max(8, ...most.values()))
  }, [rows, gutter])
  useLayoutEffect(() => {
    const el = list.current
    const read = () => {
      const top = el.getBoundingClientRect().top, next = { rows: new Map(), stops: new Map() }
      el.querySelectorAll('[data-row]').forEach(x => next.rows.set(x.dataset.row, x.getBoundingClientRect().top - top + 22))
      el.querySelectorAll('[data-top]').forEach(x => next.stops.set(x.dataset.top, x.getBoundingClientRect().top - top + 32))
      const same = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v)
      setAt(was => (same(was.rows, next.rows) && same(was.stops, next.stops) ? was : next))
    }
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [rows])
  const strands = useMemo(() => loom(rows, at, gutter, pitch), [rows, at, gutter, pitch])
  const dim = on => (lit && !on ? s.dim : '')
  return (
    <div className={s.map} ref={list} style={{ '--gut': `${gutter}px` }} data-tour="structure-map">
      <svg aria-hidden="true">
        {strands.map(({ row, d, ends }) => (
          <g key={row.key} className={dim(lit?.way(row, row.path))}>
            <path d={d} stroke="var(--sc-top, #fff)" strokeOpacity=".45" strokeWidth={Math.min(1.1, Math.max(0.14, pitch * 0.45)).toFixed(2)} />
            {ends.map(end => <path key={end.color} d={end.d} stroke={end.color} strokeWidth="1.5" />)}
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
