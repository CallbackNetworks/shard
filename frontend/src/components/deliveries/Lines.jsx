import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DAY, DAYS } from '../../utils/deliveryStanding'
import { blur, peakOf, strandOf } from './strand'
import { clockOf, dateOf, underOf } from './words'
import s from './Deliveries.module.css'

const INK = 'var(--sc-ink, #eceeef)'

/** One place's line, as the pieces `strandOf` worked out. */
function Strand({ id, strand, y, h, x0, fade, tall, hot }) {
  return (
    <g className={`${s.r} ${hot ? s.hot : ''}`}>
      <defs>
        <linearGradient id={`${id}f`} x1="0" x2="0" y1={y - h} y2={y} gradientUnits="userSpaceOnUse">
          <stop stopColor={INK} stopOpacity=".2" /><stop offset="1" stopColor={INK} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1={x0} x2={x0 + 60} y1="0" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor={INK} stopOpacity="0" /><stop offset="1" stopColor={INK} />
        </linearGradient>
      </defs>
      {strand.faces.map((d, i) => <path key={`f${i}`} d={d} fill={`url(#${id}f)`} stroke="none" />)}
      {strand.lines.map((line, i) => <path key={`l${i}`} className={s.ln} d={line.d} style={line.fade && fade ? { stroke: `url(#${id}s)` } : undefined} />)}
      {strand.end && <path className={s.end} d={strand.end} />}
      {strand.marks.map((m, i) => <path key={`m${i}`} className={`${s.miss} ${m.dim ? s.dim : ''}`} d={`M${m.x} ${y + 4}v${tall}`} />)}
    </g>
  )
}

function Name({ b, on, style, expands, onPick }) {
  const { t } = useTranslation()
  const under = underOf(b, { t })
  return (
    <button
      type="button" className={`${s.at} ${b.p.sent.length ? '' : s.idle}`} data-id={b.p.id} style={style}
      {...(expands ? { 'aria-expanded': on } : { 'aria-pressed': on })} onClick={e => onPick(b.p.id, e.currentTarget)}
    >
      <b title={b.p.name}>{b.p.name}</b>
      {under && <small>{under.bad ? <u>{under.text}</u> : under.text}</small>}
    </button>
  )
}

/** Narrow: every place is a row of a list with its own line under it. */
function Rows({ board, now, at, slim, lead, top, answer, onPick }) {
  const { t, i18n } = useTranslation()
  const ref = useRef(null), id = useId().replace(/:/g, '')
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current, read = () => setW(el.clientWidth)
    read()
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    watch?.observe(el)
    return () => watch?.disconnect()
  }, [])
  const X = useMemo(() => ms => w - (now - ms) / (DAYS * DAY) * w, [w, now])
  const peak = useMemo(() => (w ? peakOf(board.map(b => b.p), X, blur(w / DAYS)) : 1), [board, X, w])
  const tall = slim ? 52 : 84
  return (
    <div className={`${s.map} ${at ? s.sel : ''}`} ref={ref} data-tour="deliveries-lines">
      <div className={s.scale}><span className={s.axis}>{dateOf(now - DAYS * DAY, i18n.language)}</span><span className={`${s.axis} ${s.axisR}`}>{t('deliveries.now')}</span></div>
      {board.map((b, i) => {
        const on = at === b.p.id, y = slim ? 38 : 66, h = slim ? 36 : 60
        return (
          <div key={b.p.id} className={s.place}>
            <Name b={b} on={on} expands={slim && b.p.id !== lead && b.p.id !== top} onPick={onPick} />
            {b.p.sent.length > 0 && w > 0 && (
              <svg className={s.strip} aria-hidden="true" width={w} height={tall} viewBox={`0 0 ${w} ${tall}`}>
                <Strand id={`${id}${i}`} strand={strandOf(b.p, { X, x0: 0, x1: w, y, h, peak, now, back: b.r.s === 'back', keep: slim ? 2 : 2.5 })} y={y} h={h} x0={0} tall={slim ? 10 : 14} hot={on} />
              </svg>
            )}
            {on && answer}
          </div>
        )
      })}
    </div>
  )
}

const LEAST = 54

/** Wide: every line across the page, the names at their ends, the words over the lower left. */
function Sheet({ board, now, at, room, turn, onPick, onTurn }) {
  const { t, i18n } = useTranslation()
  const id = useId().replace(/:/g, ''), tip = useRef(null), cur = useRef(null), root = useRef(null)
  const plan = useMemo(() => {
    const { width, height, x0, deskTop, deskRight } = room
    const live = board.filter(b => b.p.sent.length), idle = board.filter(b => !b.p.sent.length)
    const name = width < 1300 ? 210 : 250, x1 = width - name - 39
    const X = ms => x1 - (now - ms) / (DAYS * DAY) * (x1 - x0)
    const peak = peakOf(live.map(b => b.p), X, blur((x1 - x0) / DAYS))
    // The words stand over the lower left. A line beside them starts where they end.
    const top = 126, floor = height - 46 - 20, quiet = idle.length ? idle.length * 44 + 6 : 0
    // The words stand over the lower left. Every line runs its full length above them when
    // there is room for that; only when there is not do some start beside the words. The
    // band kept clear is the same whatever the words say, so no row moves when one is picked.
    const clear = Math.min(deskTop, height - 78 - 310) - 24 - top
    const above = live.length * LEAST <= clear
    const space = above ? clear : floor - top - quiet
    let rows = live, more = 0, slots = 0
    if (rows.length * LEAST > space) {
      // Too many to draw: those in trouble stay, the healthy ones take turns.
      const fine = rows.filter(b => b.r.s === 'fine' && b.p.id !== at)
      const keep = Math.max(rows.length - fine.length, Math.floor(space / LEAST) - 1)
      const show = Math.max(1, keep - (rows.length - fine.length)), pages = Math.ceil(fine.length / show), from = (turn % pages) * show
      const cut = new Set(fine.filter((_, i) => i < from || i >= from + show))
      more = cut.size
      slots = show + rows.length - fine.length
      rows = rows.filter(b => !cut.has(b))
    }
    const n = more ? slots + 0.6 : rows.length
    const pitch = Math.min(rows.length === 1 ? 290 : rows.length < 3 ? 230 : 150, space / Math.max(1, n))
    const h = Math.min(rows.length === 1 ? 140 : rows.length === 2 ? 110 : 78, pitch * 0.6)
    const start = rows.length < 3 ? Math.max(top, ((above ? clear + top + 24 : deskTop) - pitch * rows.length) / 2 + 30) : top
    let before = 0
    const lines = rows.map((b, i) => {
      const y = Math.round(start + pitch * (i + 1) - pitch * 0.3) + 0.5, a = y > deskTop - 14 ? deskRight + 28 : x0
      const strand = strandOf(b.p, { X, x0: a, x1, y, h, peak, now, back: b.r.s === 'back', end: true, keep: 3 })
      const ly = Math.max(Math.round(strand.endY) - 10, i ? before + 42 : 0)
      before = ly
      return { b, y, a, h, strand, ly, tall: Math.min(18, pitch * 0.22) }
    })
    let y = (lines.at(-1)?.ly || top) + 58
    const fold = more ? { y, more } : null
    if (more) y += 34
    y = Math.max(y, floor - quiet)
    const rest = idle.map((b, i) => ({ b, y: y + i * 44 }))
    const ticks = []
    for (let k = DAYS; k >= 1; k -= 4) {
      const day = new Date(now - k * DAY).setHours(0, 0, 0, 0), x = X(day)
      if (x > x0 + 6 && x < x1 - 60) ticks.push({ x, day })
    }
    return { lines, fold, rest, ticks, X, x0, x1, name }
  }, [board, now, at, room, turn])

  // Point at a line and it says when that was and what happened around then.
  useEffect(() => {
    const el = root.current
    const hide = () => {
      if (tip.current) tip.current.hidden = true
      if (cur.current) cur.current.style.display = 'none'
      el.style.cursor = ''
      el.querySelectorAll(`.${s.axis}`).forEach(a => { a.style.visibility = '' })
    }
    const move = e => {
      const box = el.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
      const row = plan.lines.find(r => y > r.y - r.h - 14 && y < r.y + 24 && x >= r.a && x <= plan.x1)
      if (!row || e.target.closest('section, button, a, nav, footer')) { hide(); return }
      const near = row.b.p.sent.filter(m => Math.abs(plan.X(m.at) - x) < 9), bad = near.filter(m => m.state !== 'ok').length, ok = near.length - bad
      const ms = now - (plan.x1 - x) / (plan.x1 - plan.x0) * DAYS * DAY
      tip.current.textContent = `${dateOf(ms, i18n.language)} ${clockOf(ms).slice(0, 3)}00${ok ? t('deliveries.tipOk', { count: ok }) : ''}${bad ? t('deliveries.tipBad', { count: bad }) : ''}`
      tip.current.hidden = false
      el.style.cursor = 'pointer'
      const half = tip.current.offsetWidth / 2
      tip.current.style.left = `${Math.min(plan.x1 - half, Math.max(plan.x0 + half, x))}px`
      const mine = tip.current.getBoundingClientRect()
      el.querySelectorAll(`.${s.axis}`).forEach(a => {
        if (a === tip.current) return
        const r = a.getBoundingClientRect()
        a.style.visibility = r.right > mine.left - 6 && r.left < mine.right + 6 ? 'hidden' : ''
      })
      cur.current.style.display = ''
      cur.current.setAttribute('d', `M${x.toFixed(1)} ${row.y - row.h - 6}V${row.y + 22}`)
    }
    const click = e => {
      if (e.target.closest('section, button, a, nav, footer')) return
      const box = el.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
      const row = plan.lines.find(r => y > r.y - r.h - 10 && y < r.y + 24 && x >= r.a && x <= plan.x1 + 14)
      if (row) { e.stopPropagation(); onPick(row.b.p.id) }
    }
    const scene = el.parentElement
    scene.addEventListener('pointermove', move)
    scene.addEventListener('pointerleave', hide)
    scene.addEventListener('click', click, true)
    return () => { scene.removeEventListener('pointermove', move); scene.removeEventListener('pointerleave', hide); scene.removeEventListener('click', click, true); hide() }
  }, [plan, now, onPick, t, i18n.language])

  const right = plan.x1 + 27
  return (
    <div className={`${s.map} ${at ? s.sel : ''}`} ref={root} style={{ '--name': `${plan.name}px` }}>
      <svg aria-hidden="true">
        <path className={s.cur} ref={cur} style={{ display: 'none' }} />
        {plan.lines.map((l, i) => <Strand key={l.b.p.id} id={`${id}${i}`} strand={l.strand} y={l.y} h={l.h} x0={l.a} fade tall={l.tall} hot={at === l.b.p.id} />)}
      </svg>
      <i className={s.lines} data-tour="deliveries-lines" style={{ left: plan.x0, width: plan.x1 - plan.x0, top: 110, height: Math.max(40, room.deskTop - 130) }} />
      {plan.lines.map(l => <Name key={l.b.p.id} b={l.b} on={at === l.b.p.id} style={{ left: right, top: l.ly }} onPick={onPick} />)}
      {plan.fold && <button type="button" className={`${s.at} ${s.idle} ${s.turn}`} style={{ left: right, top: plan.fold.y }} onClick={onTurn}><b>{t('deliveries.others', { count: plan.fold.more })}</b></button>}
      {plan.rest.map(x => <Name key={x.b.p.id} b={x.b} on={at === x.b.p.id} style={{ left: right, top: x.y }} onPick={onPick} />)}
      {plan.ticks.map(tick => <span key={tick.day} className={`${s.axis} ${s.axisC}`} style={{ left: tick.x, top: 92 }}>{dateOf(tick.day, i18n.language)}</span>)}
      <span className={`${s.axis} ${s.axisR}`} style={{ left: plan.x1, top: 92 }}>{t('deliveries.now')}</span>
      <span className={`${s.axis} ${s.axisC} ${s.axisOn}`} ref={tip} style={{ top: 92 }} hidden />
    </div>
  )
}

/** The picture: one line for each place Shard sends to, over the last two weeks. */
export default function Lines({ stack, ...rest }) {
  return stack ? <Rows {...rest} /> : rest.room ? <Sheet {...rest} /> : null
}
