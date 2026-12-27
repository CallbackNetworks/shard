import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShareT } from '../share/shareLang'

const DAY = 86400000
const MIN_WEEKS = 13

const iso = d => d.toISOString().slice(0, 10)
const fmtIn = lang => d => d.toLocaleDateString(lang, { month: 'short', day: 'numeric' })

// The weeks drawn: as many as fit the width at a readable cell size, up to a
// year, ending this week. Wide enough, that is the whole year at about the
// analytics page's own 10px cells; a phone shows the most recent half or so.
export function stripWeeks(width, today = new Date(), left = 30, minCell = 9, gap = 2) {
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))
  const weeks = Math.max(MIN_WEEKS, Math.min(53, Math.floor((width - left) / (minCell + gap))))
  let start = new Date(end.getTime() - (weeks * 7 - 1) * DAY)
  // Weeks start on Monday.
  start = new Date(start.getTime() - ((start.getUTCDay() + 6) % 7) * DAY)
  return { start, end, weeks: Math.ceil((end - start) / DAY / 7 + 1 / 7) }
}

// Consecutive days with activity, ending today or yesterday.
export function streak(counts, end) {
  let n = 0
  let d = new Date(end)
  if (!counts.get(iso(d))) d = new Date(d.getTime() - DAY)
  while (counts.get(iso(d)) > 0) { n++; d = new Date(d.getTime() - DAY) }
  return n
}

// How wide a label is drawn, at most: a CJK letter is as wide as it is tall, and no
// run of Latin ones in a month's name averages more than 0.64 of that.
const wide = (label, size) => [...label].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2e7f ? size : size * 0.64), 0)
// The clear space kept between one month's name and the next.
const APART = 6

// The size of the strip's month and weekday names.
const LABEL = 13

// A month is named over the first week that starts in it. `days` is the first day of
// each week drawn and `step` the width of one. A name the next one would run into is
// left out (it is the month with only a week or two at the start of the strip). The
// last month is this one: without room after its first week its name ends where the
// strip does (`end`), unless that would reach the month before, which keeps its own.
export function monthLabels(days, step, lang, size = LABEL) {
  const all = []
  days.forEach((day, w) => {
    const prev = days[w - 1]
    if (day && (!prev || prev.getUTCMonth() !== day.getUTCMonth())) all.push({ w, label: day.toLocaleDateString(lang, { month: 'short', timeZone: 'UTC' }) })
  })
  const last = all.length - 1
  const kept = all.filter((m, i) => i === last || (all[i + 1].w - m.w) * step >= wide(m.label, size) + APART)
  const m = kept.at(-1)
  if (!m || (days.length - m.w) * step >= wide(m.label, size)) return kept
  const before = kept.at(-2)
  const from = days.length * step - wide(m.label, size)
  const clear = !before || before.w * step + wide(before.label, size) + APART <= from
  return clear ? [...kept.slice(0, -1), { ...m, end: true }] : kept.slice(0, -1)
}

/**
 * Daily activity as the analytics page draws it — small cells, more ink for a busier
 * day — sized to fill its width rather than fixed at 10px: today is framed and a
 * readout sums it up. Nothing on it moves by itself. `data` is
 * `[{ date: 'YYYY-MM-DD', count }]`.
 */
export default function ActivityStrip({ data = [], width: given = 720 }) {
  const [hover, setHover] = useState(null)
  // Drawn at the width it is given on the page, so a label is the size it says. `width`
  // only stands in until that is known.
  const box = useRef(null)
  const [seen, setSeen] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const read = () => setSeen(Math.round(el.clientWidth))
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const width = seen || given
  const { t, lang } = useShareT()
  const fmt = fmtIn(lang)
  // Monday, Wednesday and Friday name their rows; the rest stay blank.
  const ROWS = [t('share.chart.mon'), '', t('share.chart.wed'), '', t('share.chart.fri'), '', '']
  const left = 38
  const gap = 2
  const model = useMemo(() => {
    const counts = new Map(data.map(d => [d.date, d.count]))
    const { start, end, weeks } = stripWeeks(width, new Date(), left, 9, gap)
    const cells = []
    for (let w = 0; w < weeks; w++) {
      for (let r = 0; r < 7; r++) {
        const day = new Date(start.getTime() + (w * 7 + r) * DAY)
        if (day > end) continue
        cells.push({ w, r, day, count: counts.get(iso(day)) || 0 })
      }
    }
    const max = Math.max(1, ...cells.map(c => c.count))
    const total = cells.reduce((n, c) => n + c.count, 0)
    const busiest = cells.reduce((b, c) => (c.count > b.count ? c : b), { count: 0 })
    const last30 = cells.filter(c => end - c.day < 30 * DAY).reduce((n, c) => n + c.count, 0)
    return { cells, weeks, max, total, busiest, last30, end, streak: streak(counts, end) }
  }, [data, width])

  const W = width
  const cell = (W - left) / model.weeks - gap
  const top = 20
  const H = top + 7 * (cell + gap) + 4
  const x = w => left + w * (cell + gap)
  const y = r => top + r * (cell + gap)

  const months = monthLabels(Array.from({ length: model.weeks }, (_, w) => model.cells.find(c => c.w === w)?.day), cell + gap, lang)

  const readout = [
    t('share.chart.updates', { count: model.total }),
    model.busiest.count > 0 ? t('share.chart.busiest', { day: fmt(model.busiest.day), n: model.busiest.count }) : null,
    // One day is not a row of days.
    model.streak > 1 ? t('share.chart.streak', { n: model.streak }) : null,
    t('share.chart.last30', { n: model.last30 }),
  ].filter(Boolean).join('  ·  ')

  return (
    <div ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={readout} style={{ display: 'block' }}>
        {months.map(m => (
          <text key={m.w} x={m.end ? W - gap : x(m.w)} y={12} fontSize={LABEL} textAnchor={m.end ? 'end' : 'start'} fill="var(--kt-muted)">{m.label}</text>
        ))}
        {ROWS.map((label, r) => label && (
          <text key={r} x={left - 6} y={y(r) + cell / 2} fontSize={LABEL} textAnchor="end" dominantBaseline="central" fill="var(--kt-muted)">{label}</text>
        ))}
        {model.cells.map(c => {
          const level = c.count / model.max
          const isToday = (model.end - c.day) / DAY < 1
          const on = hover && hover.day.getTime() === c.day.getTime()
          return (
            <g key={`${c.w}-${c.r}`} onMouseEnter={() => setHover(c)} onMouseLeave={() => setHover(null)}>
              <rect
                x={x(c.w)} y={y(c.r)} width={cell} height={cell}
                // One ink, more of it for a busier day. Amber was the brand's colour
                // standing in for a quantity (ADR-0088: a colour means one thing).
                fill="var(--kt-ink, #f5f6f7)"
                fillOpacity={c.count ? 0.15 + 0.85 * level : 0.05}
              />
              {(isToday || on) && (
                <rect x={x(c.w) - 1.5} y={y(c.r) - 1.5} width={cell + 3} height={cell + 3} fill="none" stroke="var(--kt-ink, #f5f6f7)" strokeOpacity={on ? 0.9 : 0.6} strokeWidth={0.8} />
              )}
            </g>
          )
        })}
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 10, fontSize: 13, color: 'var(--kt-muted)' }}>
        <span>{hover ? `${fmt(hover.day)} · ${t('share.chart.updates', { count: hover.count })}` : readout}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {t('share.chart.less')}
          <i style={{ width: 8, height: 8, background: 'var(--kt-ink, #f5f6f7)', opacity: 0.05 }} />
          {[0.3, 0.55, 0.8, 1].map(o => <i key={o} style={{ width: 8, height: 8, background: 'var(--kt-ink, #f5f6f7)', opacity: o }} />)}
          {t('share.chart.more')}
        </span>
      </div>
    </div>
  )
}
