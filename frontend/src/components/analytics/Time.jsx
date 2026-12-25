import { useTranslation } from 'react-i18next'
import { MONTH, ageMarks, ageStops, spread } from '../../utils/workHistory'
import { softLine } from '../../utils/softLine'
import useSlide from './useSlide'
import { ageSaid, percentOf, span } from './words'
import s from './Analytics.module.css'

// Room a label takes, near enough to keep it on the page: a Chinese character is as wide
// as the type is tall, a Latin one about half that.
const wide = text => [...text].reduce((n, c) => n + (c > '\u2e80' ? 14 : 7.2), 0)

/**
 * The share finished by a given age, with a tick under it for every task still open
 * (ADR-0184). Early days are drawn wider than late ones, because that is where most work
 * is finished.
 */
export default function Time({ time, width, height, narrow, at, onAt }) {
  const { t } = useTranslation()
  const { curve, far, half } = time, stops = ageStops(curve)
  const margin = narrow ? 0 : 96, w = width - margin, top = narrow ? 40 : 26, base = Math.max(top + 60, height - (narrow ? 82 : 74))
  const x = age => Math.sqrt(Math.min(age, far) / far) * w, y = share => base - (base - top) * share
  const line = softLine(curve.map(p => [x(p.age), y(p.share)]))
  const shareAt = age => curve.reduce((share, p) => (p.age <= age ? p.share : share), 0)

  const ages = time.waiting.filter(age => age <= far), older = time.waiting.length - ages.length
  const stale = time.state === 'stale'
  const mark = stale ? { age: MONTH, label: t('analytics.time.byMonth', { percent: percentOf(time.share_month) }) }
    : half != null ? { age: half, label: t('analytics.time.halfHere', { span: span(half, t) }) } : null
  const end = percentOf(time.share)
  // Not said twice, and not on top of the line that everything would reach.
  const sayEnd = !(stale && end === percentOf(time.share_month)) && y(time.share) - top >= 34
  const flip = mark && x(mark.age) + 14 + wide(mark.label) > w
  const point = at == null ? null : stops[at]

  // Half a year is 182 days: its mark stands where the line ends, not a hair before it.
  const stand = age => (far > 60 && far - age < 3 ? w : x(age))
  // The last label hangs to the left of its mark where the page ends, so that is where it is.
  const ends = age => w - stand(age) < 34
  const label = age => (ends(age) ? stand(age) - 30 : stand(age))
  const slide = useSlide({
    at, steps: stops.length, onAt, name: t('analytics.time.chart'),
    words: point ? ageSaid(point, t) : t('analytics.time.now', { percent: end, span: span(far, t) }),
    find: v => {
      const age = Math.max(0, Math.min(1, v * width / w)) ** 2 * far
      return stops.reduce((best, p, i) => (Math.abs(x(p.age) - x(age)) < Math.abs(x(stops[best].age) - x(age)) ? i : best), 0)
    },
  })
  const square = p => <rect x={x(p.age) - 3.5} y={y(p.share) - 3.5} width="7" height="7" fill="var(--ink)" />
  return (
    <div className={s.curve} {...slide}>
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <defs>
          <linearGradient id="time-fade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(time.share)} y2={base}>
            <stop stopColor="var(--sc-top, #fff)" stopOpacity=".2" /><stop offset="1" stopColor="var(--sc-top, #fff)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`M0 ${top}H${w}`} className={s.ground} />
        <path d={`M0 ${base}H${w}`} className={s.ground} />
        <path d={`${line}V${base}H0Z`} fill="url(#time-fade)" />
        <path d={line} className={s.line} />
        {ageMarks(far, label, narrow ? 62 : 78).map(age => (
          <g key={age}>
            <path d={`M${stand(age).toFixed(1)} ${base}v6`} className={s.notch} />
            <text x={stand(age)} y={base + 22} textAnchor={ends(age) ? 'end' : 'middle'}>{t(`analytics.mark.${age}`)}</text>
          </g>
        ))}
        {spread(ages, x, w).map(tick => <path key={tick} d={`M${tick} ${base + 36}v20`} className={s.reading} />)}
        {narrow ? (
          <>
            <text x="0" y={top - 8} className={s.small}>{t('analytics.time.every')}</text>
            {sayEnd && <text x={width} y={y(time.share) - 10} textAnchor="end" className={`${s.small} ${s.soft}`}>{t('analytics.time.endShort', { percent: end, span: span(far, t) })}</text>}
            {time.open > 0 && <text x="0" y={base + 74} className={s.small}>{older ? t('analytics.time.openAndOlder', { count: older }) : t('analytics.time.open')}</text>}
          </>
        ) : (
          <>
            <text x={w + 12} y={top + 5}>{t('analytics.time.every')}</text>
            {sayEnd && (
              <>
                <text x={w + 12} y={y(time.share) - 3} className={s.soft}>{end}%</text>
                <text x={w + 12} y={y(time.share) + 15} className={s.soft}>{t('analytics.time.within', { span: span(far, t) })}</text>
              </>
            )}
            {time.open > 0 && <text x={w + 12} y={base + 44}>{t('analytics.time.open')}</text>}
            {older > 0 && <text x={w + 12} y={base + 62}>{t('analytics.time.andOlder', { count: older })}</text>}
          </>
        )}
        {point && <><path d={`M${x(point.age)} ${y(point.share)}V${base}`} className={s.reading} />{square(point)}</>}
        {!point && mark && (
          <>
            <path d={`M${x(mark.age)} ${y(shareAt(mark.age))}V${base}`} className={s.reading} />
            {square({ age: mark.age, share: shareAt(mark.age) })}
            <text x={x(mark.age) + (flip ? -12 : 14)} y={y(shareAt(mark.age)) + (flip ? -12 : 24)} textAnchor={flip ? 'end' : undefined} className={s.ink}>{mark.label}</text>
          </>
        )}
      </svg>
    </div>
  )
}
