import { useEffect, useMemo, useRef, useState } from 'react'
import useLoad from '../../hooks/useLoad'
import useWidth from '../../hooks/useWidth'
import { DAY, dateOf, readerDay } from '../../utils/readerDay'
import useSlide from '../analytics/useSlide'
import { useShareT } from '../share/shareLang'
import { whole } from '../share/utils'
import { widthOf } from '../structure/measure'
import said from '../share/ShareAnalytics.module.css'
import s from './ActivityStrip.module.css'

const MIN_WEEKS = 13

const iso = d => d.toISOString().slice(0, 10)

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

// The size of the strip's month and weekday names, and how wide one is drawn.
const LABEL = 13
const drawn = label => widthOf(label, { size: LABEL })
// The clear space kept between one month's name and the next, and the least there may
// be before a name that ends with the strip.
const APART = 10
const TIGHT = 6
/** The least a day is tall. */
const TALL = 15
// The fewest updates a day needs to be drawn at full ink, however quiet the rest are.
const FULL = 4

// A month is named over the first week that starts in it. `days` is the first day of
// each week drawn and `step` the width of one. The month the strip opens part-way
// through is not named, and neither is a name the next one would run into. The
// last month is this one: without room after its first week its name ends where the
// strip does (`end`), unless that would reach the month before, which keeps its own.
export function monthLabels(days, step, lang, wide = drawn) {
  const all = []
  days.forEach((day, w) => {
    const prev = days[w - 1]
    if (!day || (!prev && day.getUTCDate() > 7)) return
    if (!prev || prev.getUTCMonth() !== day.getUTCMonth()) all.push({ w, label: day.toLocaleDateString(lang, { month: 'short', timeZone: 'UTC' }) })
  })
  const last = all.length - 1
  const kept = all.filter((m, i) => i === last || (all[i + 1].w - m.w) * step >= wide(m.label) + APART)
  const m = kept.at(-1)
  if (!m || (days.length - m.w) * step >= wide(m.label)) return kept
  const before = kept.at(-2)
  const from = days.length * step - wide(m.label)
  const clear = !before || before.w * step + wide(before.label) + TIGHT <= from
  return clear ? [...kept.slice(0, -1), { ...m, end: true }] : kept.slice(0, -1)
}

/**
 * When the work was updated, a cell a day and more ink for a busier one, sized to fill its
 * width. The line above it sums it up, and says a day's own number while one is read off.
 * Nothing on it moves by itself. `data` is `[{ date: 'YYYY-MM-DD', count }]`, in the
 * reader's own days. A day with updates, once it is pressed or reached with the keyboard,
 * offers to go to them: `reach(day)` has them fetched and `onDay(day)` goes there. `back` is
 * the day a reader comes back from, `{ day, going }`: it is read again, once (`onBack`).
 */
export default function ActivityStrip({ data = [], width: given = 720, reach, onDay, back, onBack }) {
  // The day and not its place: how many weeks are drawn goes with the width.
  const [read, setRead] = useState(null)
  // Drawn at the width it is given on the page, so a label is the size it says. `width`
  // only stands in until that is known.
  const [box, seen] = useWidth()
  const width = seen || given
  const { t, lang } = useShareT()
  // Monday, Wednesday and Friday name their rows; the rest stay blank.
  const ROWS = [t('share.chart.mon'), '', t('share.chart.wed'), '', t('share.chart.fri'), '', '']
  const left = 38
  const gap = 2
  const today = readerDay(Date.now())
  const model = useMemo(() => {
    const counts = new Map(data.map(d => [d.date, d.count]))
    const { start, end, weeks } = stripWeeks(width, new Date(today * DAY), left, 9, gap)
    const cells = Array.from({ length: (end - start) / DAY + 1 }, (_, i) => {
      const day = new Date(start.getTime() + i * DAY)
      return { w: Math.floor(i / 7), r: i % 7, day, count: counts.get(iso(day)) || 0 }
    })
    // The readout is about everything it was given, not the weeks this width has room
    // for: the same link says the same numbers on a phone and on a desk.
    const all = data.filter(d => d.date <= iso(end))
    const max = Math.max(FULL, ...all.map(c => c.count))
    const total = all.reduce((n, c) => n + c.count, 0)
    const last30 = cells.slice(-30).reduce((n, c) => n + c.count, 0)
    return { cells, weeks, max, total, last30, streak: streak(counts, end), first: start / DAY }
  }, [data, width, today])

  const W = width
  const cell = (W - left) / model.weeks - gap
  // On a phone a day is as wide as half a year leaves it, and taller than that: a finger
  // finds its row.
  const tall = Math.max(cell, TALL)
  const top = 20
  const H = top + 7 * (tall + gap) + 4
  const x = w => left + w * (cell + gap)
  const y = r => top + r * (tall + gap)

  const months = monthLabels(Array.from({ length: model.weeks }, (_, w) => model.cells[w * 7]?.day), cell + gap, lang)

  const readout = whole([
    t('share.chart.updates', { count: model.total }),
    // One day is not a row of days.
    model.streak > 1 ? t('share.chart.streak', { n: model.streak }) : null,
    t('share.chart.last30', { n: model.last30 }),
  ].filter(Boolean).join(t('share.chart.comma')) + t('scene.stop'))
  const dayRead = c => whole(t('share.chart.read', { date: dateOf(c.day / DAY, lang), count: c.count }) + t('scene.stop'))

  const last = model.cells.length - 1
  const at = read != null && read >= model.first ? read - model.first : null
  const held = at == null ? null : model.cells[at]
  const now = held ? dayRead(held) : readout
  const around = useRef(null)
  const [kept, setKept] = useState(false)
  // The day under the mouse, which need not be the one that is kept.
  const [over, setOver] = useState(null)
  const find = (across, down) => {
    const inside = (v, of) => Math.min(of - 1, Math.max(0, Math.floor(v * of)))
    return Math.min(last, inside(across, model.weeks) * 7 + inside(down, 7))
  }
  const slide = useSlide({
    around, kept, onKept: setKept,
    at, steps: last + 1, rows: 7, onAt: i => setRead(i == null ? null : model.first + i), name: t('share.analytics.activity'), words: now, find,
  })
  const days = slide.ref
  useEffect(() => {
    if (!back) return
    onBack()
    setRead(back.day)
    setKept(true)
    days.current.focus({ preventScroll: true })
    days.current.scrollIntoView?.({ block: 'start', behavior: back.going })
  }, [back, onBack, days])
  const frame = (c, held) => <rect className={held ? s.held : s.today} x={x(c.w) - 1.5} y={y(c.r) - 1.5} width={cell + 3} height={tall + 3} />

  const leads = !!onDay && held?.count > 0
  const load = useLoad()
  // Going on to another day, or away, is not waiting for this one any more.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `drop` only sets state
  useEffect(() => load.drop, [read])
  const waits = { loading: t('share.loading'), failed: t('share.changes.failedLoad') }[load.state]

  return (
    <div ref={around}>
      <p className={said.said} data-reading={held ? true : undefined} data-rest={readout} data-read={dayRead(model.cells.reduce((a, b) => (b.count > a.count ? b : a)))}><span>{now}</span></p>
      <div ref={box} className={s.strip}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" aria-hidden="true">
          {months.map(m => (
            <text key={m.w} x={m.end ? W - gap : x(m.w)} y={12} fontSize={LABEL} textAnchor={m.end ? 'end' : 'start'}>{m.label}</text>
          ))}
          {ROWS.map((label, r) => label && (
            <text key={r} x={left - 6} y={y(r) + tall / 2} fontSize={LABEL} textAnchor="end" dominantBaseline="central">{label}</text>
          ))}
          {/* One ink, more of it for a busier day. */}
          {model.cells.map((c, i) => <rect key={i} className={s.day} x={x(c.w)} y={y(c.r)} width={cell} height={tall} fillOpacity={c.count ? 0.15 + 0.85 * c.count / model.max : 0.05} />)}
          {frame(model.cells[last])}
          {held && frame(held, true)}
        </svg>
        <div
          className={s.slide} style={{ left, top, cursor: onDay && model.cells[over]?.count ? 'pointer' : undefined }} {...slide}
          onPointerMove={e => {
            slide.onPointerMove(e)
            const box = e.currentTarget.getBoundingClientRect()
            if (box.width) setOver(find((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height))
          }}
        />
      </div>
      <div className={s.foot}>
        {kept && leads && (
          <button
            type="button"
            onClick={() => load.run(() => reach(read), () => onDay(read))}
            // The keyboard stays on the days: some browsers give a pressed button none, and
            // the reading would be let go before the press is over.
            onMouseDown={e => e.preventDefault()}
            onBlur={e => { if (!around.current?.contains(e.relatedTarget)) setRead(null) }}
            onKeyDown={e => { if (e.key === 'Escape') slide.ref.current?.focus() }}
          >
            {waits || t('share.chart.seeDay')}
          </button>
        )}
        <span className="kt-sr-only" role="status">{waits}</span>
        <div className={s.legend} aria-hidden="true">
          {t('share.chart.less')}
          {[0.05, 0.3, 0.55, 0.8, 1].map(o => <i key={o} style={{ opacity: o }} />)}
          {t('share.chart.more')}
        </div>
      </div>
    </div>
  )
}
