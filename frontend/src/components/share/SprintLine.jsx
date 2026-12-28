import { useId } from 'react'
import useSlide from '../analytics/useSlide'
import { softLine } from '../../utils/softLine'
import { dateOf } from '../../utils/readerDay'
import { useShareT } from './shareLang'
import s from './ShareSprints.module.css'

/** Room over the line for the number of the day being read. */
const TOP = 30, UNDER = 28
/** What a date under the picture takes, and the room to the next. */
const wide = text => [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 14 : 8), 12)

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
  // The dates that have room: how it began, its end and today. The date of an end that comes
  // early in the picture starts there, any other ends there.
  const from = dateOf(first, lang), to = end == null ? '' : dateOf(last, lang), now = t('share.changes.today')
  const early = end != null && end < wide(from) + wide(to) && end + wide(to) < w
  const [before, after] = end == null ? [w - wide(now), 0] : early ? [end, end + wide(to)] : [end - wide(to), end]
  const slide = useSlide({
    at, steps: today, onAt, name: t('share.sprint.chart'), words: said,
    find: v => { const i = Math.round(v * width / w * span); return i >= today ? null : Math.max(0, i) },
  })
  // The line only falls, so over its own point the number is clear of it, but where days are
  // a few pixels each a fall just before it comes down through the number.
  const steep = seen[Math.max(0, Math.round(point - 7 / w * span))] > left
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
        <text x={x(point) + (steep ? 6 : -3.5)} y={y(left) - 13} className={s.count}>{left}</text>
        {before > wide(from) && <text x="0" y={height - 4}>{from}</text>}
        {to && <text x={end} y={height - 4} textAnchor={early ? 'start' : 'end'}>{to}</text>}
        {w - after > wide(now) && <text x={w} y={height - 4} textAnchor="end">{now}</text>}
      </svg>
    </div>
  )
}
