import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import RowName, { StopName } from './RowName'
import s from './Structure.module.css'

const px = n => `${Math.round(n * 10) / 10}px`
const LATE = 'var(--late)', FAILED = 'var(--fail-ink)', PLAIN = 'var(--ink)'

/**
 * Where the work is (ADR-0185): one line for every unfinished task, from what is at the top
 * to the project it is in. `plan` says where everything goes; a choice only changes what is
 * lit, so nothing moves under the pointer.
 */
export default function Where({ plan, work, lit, chosen, none, onPick, onOpen }) {
  const { t } = useTranslation()
  const id = useId()
  const dim = on => (lit && !on ? s.dim : '')
  const ends = (row, tone) => row.ends.filter(end => (end.late ? 'late' : end.failed ? 'failed' : 'plain') === tone).map(end => `M${plan.tip - 14} ${end.y.toFixed(1)}H${plan.tip}`).join('')
  const thick = Math.min(2, Math.max(plan.gap * 0.6, Math.min(1, plan.gap * 0.9)))
  return (
    <div className={s.map} data-tour="structure-map">
      <svg aria-hidden="true">
        <defs>
          <linearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1="0" x2={plan.names} y1="0" y2="0"><stop stopColor="var(--sc-top, #fff)" stopOpacity=".3" /><stop offset="1" stopColor="var(--sc-top, #fff)" stopOpacity=".62" /></linearGradient>
          {plan.rows.some(row => row.from != null) && <linearGradient id={`${id}n`} gradientUnits="userSpaceOnUse" x1={plan.rows.find(row => row.from != null).from} x2={plan.tip} y1="0" y2="0"><stop stopColor="var(--sc-top, #fff)" stopOpacity="0" /><stop offset=".6" stopColor="var(--sc-top, #fff)" stopOpacity=".45" /><stop offset="1" stopColor="var(--sc-top, #fff)" stopOpacity=".62" /></linearGradient>}
        </defs>
        <g strokeWidth={Math.min(1.25, Math.max(0.14, plan.pitch * 0.4)).toFixed(2)} stroke={`url(#${id}l)`}>
          {plan.strands.map(strand => (
            <g key={strand.key} className={dim(lit?.way(strand.row, strand.path))}>
              <path d={strand.d} />
              {strand.dashed.map((d, i) => <path key={i} d={d} strokeDasharray="7 4" strokeDashoffset={i * 11 / 3} />)}
            </g>
          ))}
        </g>
        {plan.rows.map(row => (
          <g key={row.key} className={dim(lit?.row(row))} strokeWidth={thick.toFixed(2)}>
            {row.from != null && row.ends.length > 0 && <path stroke={`url(#${id}n)`} strokeWidth={Math.min(1, Math.max(0.14, plan.gap * 0.4)).toFixed(2)} d={row.ends.map(end => `M${row.from} ${end.y.toFixed(1)}H${plan.tip}`).join('')} />}
            <path stroke={PLAIN} d={ends(row, 'plain')} /><path stroke={FAILED} d={ends(row, 'failed')} /><path stroke={LATE} d={ends(row, 'late')} />
          </g>
        ))}
      </svg>
      {plan.stops.map(stop => (stop.id ? (
        <button
          key={stop.key} type="button" data-id={stop.id} aria-pressed={chosen === stop.id} onClick={e => onPick(stop.id, e.currentTarget)}
          className={`${s.at} ${s.stop} ${dim(lit?.stops.has(stop.id) || lit?.id === stop.id || stop.bundles.some(x => lit?.station && lit.way(x.row, x.path) && x.path.indexOf(lit.id) < x.path.indexOf(stop.id)))}`}
          style={{ left: px(stop.x), top: px(stop.y), maxWidth: px(stop.w) }}
        ><StopName id={stop.id} work={work} silent={!stop.split} /></button>
      ) : (
        <span key={stop.key} className={`${s.at} ${s.none} ${dim(stop.bundles.some(x => lit?.way(x.row, x.path)))}`} style={{ left: px(stop.x), top: px(stop.y) }}><b>{none}</b></span>
      )))}
      {plan.label && <span className={`${s.at} ${s.none} ${dim(false)}`} style={{ left: px(plan.label.x), top: px(plan.label.y) }}><b>{t('hierarchy.noOwner')}</b></span>}
      {plan.rows.map(row => (
        <button
          key={row.key} type="button" className={`${s.at} ${dim(lit?.row(row))} ${row.tasks.length || row.row?.failed ? '' : s.idle}`}
          style={{ left: px(plan.names), top: px(row.y - 12), maxWidth: `calc(100% - ${px(plan.names)})`, paddingLeft: row.sub ? px(row.sub * 16) : undefined }}
          {...(row.fold ? { 'data-open': row.path.at(-1) || 'loose', 'aria-expanded': false, onClick: e => onOpen(row, e.currentTarget) } : { 'data-id': row.row.id, 'aria-pressed': chosen === row.row.id, onClick: e => onPick(row.row.id, e.currentTarget) })}
        ><RowName row={row} work={work} /></button>
      ))}
    </div>
  )
}
