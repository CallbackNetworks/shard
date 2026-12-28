import { useId } from 'react'
import useSlide from '../analytics/useSlide'
import { softLine } from '../../utils/softLine'
import { dateOf } from '../../utils/sprint'
import { useShareT } from './shareLang'
import s from './ShareSprints.module.css'

/** Room over the line for the number of the day being read. */
const TOP = 30, UNDER = 28
/** The most a date under the picture takes. */
const LABEL = 60

/**
 * What a sprint had left day by day, up to today. The straight line is the pace that ends it
 * on time, from everything to nothing; without an end there is none to draw. A sprint that
 * ran over goes on past its last day.
 */
export default function SprintLine({ sprint, width, height, narrow, at, onAt, said }) {
  const { t, lang } = useShareT()
  const fade = useId()
  const { seen, span, total, first, last, pace } = sprint
  const w = width - (narrow ? 44 : 96), base = height - UNDER, today = seen.length - 1
  const x = i => i / span * w, y = left => base - (base - TOP) * left / total
  const point = at ?? today, left = seen[point], end = last == null ? null : x(last - first), over = end != null && today > last - first
  const slide = useSlide({
    at, steps: today, onAt, name: t('share.sprint.chart'), words: said,
    find: v => { const i = Math.round(v * width / w * span); return i >= today ? null : Math.max(0, i) },
  })
  const line = softLine(seen.map((n, i) => [x(i), y(n)]))
  return (
    <div className={s.slide} {...slide}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
        <linearGradient id={fade} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={TOP} y2={base}>
          <stop stopColor="var(--kt-ink)" stopOpacity=".2" /><stop offset="1" stopColor="var(--kt-ink)" stopOpacity="0" />
        </linearGradient>
        <path d={`M0 ${base}H${w}`} className={s.ground} />
        <path d={`${line}V${base}H0Z`} fill={`url(#${fade})`} />
        {pace(0) != null && <path d={`M0 ${y(total)}L${end} ${base}`} className={s.pace} />}
        {over && <path d={`M${end} ${base}v6`} className={s.notch} />}
        <path d={line} className={s.line} />
        <path d={`M${x(point)} ${y(left)}V${base}`} className={s.reading} />
        <rect x={x(point) - 3.5} y={y(left) - 3.5} width="7" height="7" className={s.point} />
        {/* The line only falls, so over its own point the number is clear of it. */}
        <text x={x(point) - 3.5} y={y(left) - 13} className={s.count}>{left}</text>
        {(end ?? w) > LABEL * 2 && <text x="0" y={height - 4}>{dateOf(first, lang)}</text>}
        {end != null && <text x={end} y={height - 4} textAnchor={end < LABEL ? 'start' : 'end'}>{dateOf(last, lang)}</text>}
        {(end == null || w - end > LABEL * (end < LABEL ? 2 : 1)) && <text x={w} y={height - 4} textAnchor="end">{t('share.changes.today')}</text>}
      </svg>
    </div>
  )
}
