import { useId } from 'react'
import useSlide from '../analytics/useSlide'
import { softLine } from '../../utils/softLine'
import { useShareT } from './shareLang'
import s from './ShareSprints.module.css'

const TOP = 14, UNDER = 28

/**
 * What a sprint had left day by day, up to today, over the room it has to its end. The
 * straight line is an even pace from everything to nothing; without an end there is no such
 * pace, and none is drawn.
 */
export default function SprintLine({ sprint, width, height, narrow, at, onAt, said }) {
  const { t, lang } = useShareT()
  const fade = useId()
  const { seen, span, total, end, start } = sprint
  const w = width - (narrow ? 44 : 96), base = height - UNDER, today = seen.length - 1
  const x = i => i / span * w, y = left => base - (base - TOP) * left / total
  const point = at ?? today, left = seen[point].remaining
  const slide = useSlide({
    at, steps: today, onAt, name: t('share.sprint.chart'), words: said,
    find: v => { const i = Math.round(v * width / w * span); return i >= today ? null : Math.max(0, i) },
  })
  const line = softLine(seen.map((d, i) => [x(i), y(d.remaining)]))
  const date = day => new Date(day).toLocaleDateString(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  // On the side of the line that the even pace is not.
  const behind = !end || left >= total * (1 - point / span)
  return (
    <div className={s.slide} {...slide}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
        <linearGradient id={fade} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={TOP} y2={base}>
          <stop stopColor="var(--kt-ink)" stopOpacity=".2" /><stop offset="1" stopColor="var(--kt-ink)" stopOpacity="0" />
        </linearGradient>
        <path d={`M0 ${base}H${w}`} className={s.ground} />
        <path d={`${line}V${base}H0Z`} fill={`url(#${fade})`} />
        {end && <path d={`M0 ${y(total)}L${w} ${base}`} className={s.pace} />}
        <path d={line} className={s.line} />
        <path d={`M${x(point)} ${y(left)}V${base}`} className={s.reading} />
        <rect x={x(point) - 3.5} y={y(left) - 3.5} width="7" height="7" className={s.point} />
        <text x={x(point) + 10} y={Math.min(base - 6, y(left) + (point === span ? 6 : behind ? -8 : 22))} className={s.count}>{left}</text>
        <text x="0" y={height - 6}>{date(start)}</text>
        <text x={w} y={height - 6} textAnchor="end">{end ? date(end) : t('share.changes.today')}</text>
      </svg>
    </div>
  )
}
