import { useTranslation } from 'react-i18next'
import { monthStarts } from '../../utils/workHistory'
import { softLine } from '../../utils/softLine'
import useSlide from './useSlide'
import { weekSaid } from './words'
import s from './Analytics.module.css'

/**
 * How many were left unfinished, week by week, and under it what came in and what left
 * (ADR-0184). The line and the dashes are the same sum: up by one above, down by one below.
 */
export default function Pile({ pile, now, width, height, narrow, at, onAt }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { weeks } = pile, n = weeks.length
  const from = Date.parse(pile.from), to = Date.parse(now)
  const margin = narrow ? 0 : 96, strip = narrow ? 64 : 84, under = narrow ? 52 : 34, top = 26
  // A few weeks spread over the whole width would be four slabs, not a history.
  const w = (width - margin) * (n < 8 && !narrow ? 0.6 : 1)
  const base = Math.max(top + 60, height - strip - under)
  const levels = [pile.open_before, ...weeks.map(k => k.open)]
  const most = Math.max(10, ...levels) * 1.06
  const x = i => i / n * w, y = k => base - (base - top) * k / most
  // The highest the line stands anywhere over a stretch, so a number can be set clear of it.
  const over = (left, right) => {
    const level = p => { const i = Math.min(n - 1, Math.max(0, Math.floor(p / w * n))); return levels[i] + (levels[i + 1] - levels[i]) * (p / w * n - i) }
    return y(Math.max(level(left), level(Math.min(w, right)), ...levels.filter((_, i) => x(i) > left && x(i) < right)))
  }
  const line = softLine(levels.map((k, i) => [x(i), y(k)]))

  const failures = weeks.some(k => k.failed)
  const big = Math.max(3, ...weeks.map(k => Math.max(k.came_in, k.finished + k.failed)))
  const middle = base + under + strip / 2, room = strip / 2 - 3, fits = Math.min(5, room / big)
  // Whole pixels, so every gap between two dashes is the same.
  const step = fits < 3 ? fits : Math.floor(fits)
  const slot = w / n, dash = Math.max(3, Math.min(slot - 8, 46)), inset = (slot - dash) / 2
  // A dash each while they can be told apart, and one block when they cannot.
  const stack = (count, before, dir, left, fill, key) => {
    if (!count) return null
    if (step < 3) {
      const size = count * step, start = middle + dir * (2 + before * step)
      return <rect key={key} x={left} y={dir < 0 ? start - size : start} width={dash} height={size} fill={fill} />
    }
    return Array.from({ length: count }, (_, j) => (
      <rect key={`${key}${j}`} x={left} y={Math.round(middle + dir * (3 + (before + j) * step)) - (dir < 0 ? 2 : 0)} width={dash} height="2" fill={fill} />
    ))
  }

  const point = at == null ? n : at + 1, open = levels[point], end = at == null
  const beside = end && !narrow
  const slide = useSlide({
    at, steps: n, onAt, name: t('analytics.pile.chart'),
    words: at == null ? t('analytics.pile.now', { count: pile.open }) : weekSaid(weeks[at], t, lang),
    // A week is read wherever its dashes stand; beside the last one is now.
    find: v => { const i = Math.floor(v * width / w * n); return i >= n ? null : Math.max(0, i) },
  })
  // A digit of the number read is 11px wide at the most. It stays on the picture, clear of
  // the line, but never so far up that it leaves its own point.
  const size = String(open).length * 11, last = !beside && x(point) - 8 + size > w, here = last ? w : Math.max(0, x(point) - 8)
  const months = monthStarts(from, to, narrow ? 3 : 7).map(time => ({ time, left: (time - from) / (to - from) * w })).filter(m => m.left < w - 30)
  return (
    <div className={s.curve} {...slide}>
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <defs>
          <linearGradient id="pile-fade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(Math.max(...levels, 1))} y2={base}>
            <stop stopColor="var(--sc-top, #fff)" stopOpacity=".2" /><stop offset="1" stopColor="var(--sc-top, #fff)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`M0 ${base}H${w}`} className={s.ground} />
        <path d={`${line}V${base}H0Z`} fill="url(#pile-fade)" />
        <path d={line} className={s.line} />
        {months.map(m => <text key={m.time} x={m.left} y={base + 20}>{new Date(m.time).toLocaleDateString(lang, { month: 'short' })}</text>)}
        {weeks.map((k, i) => (
          <g key={k.to} opacity={at != null && at !== i ? 0.35 : 1}>
            {stack(k.came_in, 0, -1, x(i) + inset, 'var(--ink)', 'in')}
            {stack(k.finished, 0, 1, x(i) + inset, 'var(--sc-dim, #7d868c)', 'out')}
            {stack(k.failed, k.finished, 1, x(i) + inset, 'var(--fail-ink)', 'failed')}
          </g>
        ))}
        {narrow
          ? <text x="0" y={base + 44} className={s.small}><tspan className={s.ink}>{t('analytics.pile.cameIn')}</tspan><tspan dx="16" className={s.out}>{t('analytics.pile.finished')}</tspan>{failures && <tspan dx="16" className={s.failed}>{t('analytics.pile.failed')}</tspan>}</text>
          : (
            <>
              <text x={w + 12} y={middle - 12} className={s.ink}>{t('analytics.pile.cameIn')}</text>
              <text x={w + 12} y={middle + 20} className={s.out}>{t('analytics.pile.finished')}</text>
              {failures && <text x={w + 12} y={middle + 38} className={s.failed}>{t('analytics.pile.failed')}</text>}
            </>
          )}
        {end && pile.open_before > 0 && <text x="0" y={over(0, 24) - 12} className={s.soft}>{pile.open_before}</text>}
        <path d={`M${x(point)} ${y(open)}V${base}`} className={s.reading} />
        <rect x={x(point) - 3.5} y={y(open) - 3.5} width="7" height="7" fill="var(--ink)" />
        {beside ? (
          <>
            <text x={w + 12} y={y(open) + 5} className={s.now}>{open}</text>
            <text x={w + 12} y={y(open) + 24} className={s.soft}>{t('analytics.pile.open')}</text>
          </>
        ) : (
          <text x={here} y={Math.max(y(open) - 48, (last ? over(w - size, w) : over(here, here + size)) - 14)} textAnchor={last ? 'end' : undefined} className={s.here}>{open}</text>
        )}
      </svg>
    </div>
  )
}
