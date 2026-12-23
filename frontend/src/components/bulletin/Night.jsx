import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { clockOf, orderGroups, shorten } from '../../utils/bulletin'
import { hoursOpen, nightLanes, openAt } from '../../utils/nightLanes'
import { stillNow } from '../../hooks/useStillMotion'
import { handName } from './words'
import Third from './Third'
import s from './Bulletin.module.css'

const REPLAY = 14000
const HUES = ['var(--agent-a)', 'var(--agent-b)', 'var(--agent-c)']
const NARROW = '(max-width: 900px)'

// Hours that divide the night into four or so, on the clock's own marks.
function ticksOf(start, end) {
  const hours = (end - start) / 3600e3
  const step = [1, 2, 3, 6, 12, 24, 48, 96, 168].find(h => hours / h <= 6) || 336
  const first = new Date(start)
  first.setMinutes(0, 0, 0)
  const out = []
  for (let at = first.getTime(); at < end; at += 3600e3) {
    const d = new Date(at)
    const mark = step >= 24 ? d.getHours() === 0 && Math.round(d.getTime() / 864e5) % (step / 24) === 0 : d.getHours() % step === 0
    if (mark && at > start) out.push(at)
  }
  return out
}

/** Who had what open, and when: drawn whole, and draggable to any moment of it. */
export default function Night({ data, room, height }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const box = useRef(null)
  const [width, setWidth] = useState(0)
  const [narrow, setNarrow] = useState(() => !!window.matchMedia?.(NARROW).matches)
  const [head, setHead] = useState(1)
  const [pointed, setPointed] = useState(null)
  const [playing, setPlaying] = useState(false)
  const drag = useRef(null)
  const gutter = narrow ? 64 : 92
  const start = Date.parse(data.since), end = Date.parse(data.generated_at)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    const measure = () => { setWidth(el.clientWidth); setNarrow(!!window.matchMedia?.(NARROW).matches) }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const names = useMemo(() => {
    const m = new Map(data.stories.map(x => [x.id, x.title]))
    for (const e of data.events) if (e.title && !m.has(e.subject_id)) m.set(e.subject_id, e.title)
    return m
  }, [data])
  const inner = Math.max(200, width - gutter)
  const lanes = useMemo(() => {
    const groups = orderGroups(data.stories, narrow ? 14 : room)
    const kept = narrow && data.stories.length > 14 ? groups.filter(g => g.key === 'open') : groups
    return nightLanes({ work: data.work, events: data.events, stories: data.stories, start, end, width: inner, narrow, named: new Set(kept.flatMap(g => g.shown.map(x => x.id))) })
  }, [data, start, end, inner, narrow, room])
  const agents = useMemo(() => lanes.filter(l => l.hand === 'agent').map(l => l.name), [lanes])
  const hue = lane => (lane.hand === 'agent' ? HUES[agents.indexOf(lane.name) % HUES.length] : lane.hand === 'ci' ? 'var(--ci)' : 'var(--auto)')
  const tracks = lanes.reduce((n, l) => n + l.tracks.length, 0)
  const tall = narrow ? (tracks > 12 ? 20 : 30) : Math.max(15, Math.min(42, Math.floor((height - 28 - lanes.length * 13 - (tracks - lanes.length) * 4) / Math.max(1, tracks))))

  const now = start + (end - start) * head
  const say = useMemo(() => {
    if (pointed) {
      const seen = data.events.filter(e => e.subject_id === pointed).reverse()
      const what = seen.map(e => `${handName(e.hand, e.name, t)} ${clockOf(e.at, lang)}`)
      return `${shorten(names.get(pointed) || '', 80)}${t('bulletin.stop')}${what.length ? ` ${what.slice(0, 5).join(t('bulletin.comma'))}${t('bulletin.stop')}` : ''}`
    }
    if (head >= 1) return t('bulletin.nightHint')
    const on = openAt(data.work, now)
    if (!on.length) return t('bulletin.nobodyAt', { time: clockOf(now, lang) })
    const said = on.map(({ name, ids }) => {
      const list = ids.slice(0, 3).map(id => shorten(names.get(id) || '', 34)).join(t('bulletin.comma'))
      return `${name}${t('bulletin.colon')}${list}${ids.length > 3 ? t('bulletin.andMore', { count: ids.length - 3 }) : ''}${t('bulletin.stop')}`
    })
    return `${clockOf(now, lang)}${t('bulletin.stop')} ${said.join(' ')}`
  }, [pointed, head, now, data, names, t, lang])

  useEffect(() => {
    if (!playing) return undefined
    let frame = 0, last = performance.now()
    const tick = at => {
      const step = Math.min(100, at - last) / REPLAY
      last = at
      setHead(h => {
        const next = Math.min(1, h + (document.hidden ? 0 : step))
        if (next >= 1) setPlaying(false)
        return next
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const seek = useCallback(k => { setPlaying(false); setPointed(null); setHead(Math.max(0, Math.min(1, k))) }, [])
  const at = e => { const r = e.currentTarget.getBoundingClientRect(); return (e.clientX - r.left - gutter) / (r.width - gutter) }
  const under = (x, y) => [[0, 0], [0, -9], [0, 9], [-9, 0], [9, 0]]
    .map(([dx, dy]) => document.elementFromPoint(x + dx, y + dy)?.closest?.('[data-piece]')?.dataset.piece).find(Boolean)
  const pointer = {
    onPointerDown: e => { drag.current = { x: e.clientX, far: false }; e.currentTarget.setPointerCapture?.(e.pointerId) },
    onPointerMove: e => {
      if (!drag.current) { if (e.pointerType !== 'touch') setPointed(e.target.closest('[data-piece]')?.dataset.piece || null); return }
      if (!drag.current.far && Math.abs(e.clientX - drag.current.x) < (e.pointerType === 'mouse' ? 5 : 10)) return
      drag.current.far = true
      seek(at(e))
    },
    // A press that did not move asks for a name; only a drag moves the time.
    onPointerUp: e => {
      const moved = drag.current?.far
      drag.current = null
      e.currentTarget.releasePointerCapture?.(e.pointerId)
      if (moved) return
      const id = under(e.clientX, e.clientY)
      if (id) setPointed(id); else seek(at(e))
    },
    onPointerCancel: () => { drag.current = null },
    onPointerLeave: e => { if (!drag.current && e.pointerType === 'mouse') setPointed(null) },
    onKeyDown: e => {
      const step = { ArrowLeft: -1 / 60, ArrowDown: -1 / 60, ArrowRight: 1 / 60, ArrowUp: 1 / 60, PageDown: -0.1, PageUp: 0.1, Home: -1, End: 1 }[e.key]
      if (step) { e.preventDefault(); seek(head + step) }
    },
  }

  // The headline is the busiest agent, or the one thing the night left unfinished.
  const headline = () => {
    if (!agents.length) return t('bulletin.night.none')
    const hours = agents.map(name => ({ name, h: hoursOpen(data.work, name) })).sort((a, b) => b.h - a.h)[0]
    const open = data.stories.filter(x => x.group === 'open'), done = data.stories.filter(x => x.group === 'finished')
    const trouble = data.stories.some(x => x.group === 'needs_you')
    if (open.length === 1 && done.length > 6 && !trouble) return t('bulletin.night.allBut', { title: shorten(open[0].title, 40) })
    return t('bulletin.night.hours', { name: hours.name, count: Math.max(1, Math.round(hours.h)) })
  }
  const outcome = name => {
    const mine = new Set(data.work.filter(w => w.name === name).map(w => w.subject_id))
    const open = data.work.filter(w => w.name === name && w.open).length
    return open ? t('bulletin.doneAndOpen', { done: mine.size - open, open }) : t('bulletin.tasks', { count: mine.size })
  }
  const ci = data.events.filter(e => e.hand === 'ci')
  const failed = ci.filter(e => e.status === 'failed').length
  const x = v => gutter + v

  return (
    <>
      <div className={s.board} style={{ '--t': `${tall}px`, '--g': `${gutter}px` }} data-tour="bulletin-night">
        <div className={s.axis} aria-hidden="true">
          <span className={s.first} style={{ left: 0 }}>{data.left ? t('bulletin.youLeft') : clockOf(start, lang)}</span>
          {!narrow && ticksOf(start, end).map(v => {
            const left = (v - start) / (end - start) * inner
            const hide = left < 90 || left > inner - 60 || (head < 1 && Math.abs(left - head * inner) < 52)
            return !hide && <span key={v} style={{ left }}>{new Date(v).getHours() === 0 ? new Date(v).toLocaleDateString(lang, { weekday: 'short' }) : clockOf(v, lang)}</span>
          })}
          <span className={s.last} style={{ left: '100%' }}>{t('bulletin.now')}</span>
        </div>
        <div
          ref={box} className={`${s.lanes} ${pointed ? s.pointing : ''} ${tall < 21 ? s.tight : ''}`} {...pointer}
          role="slider" tabIndex={0} aria-label={t('bulletin.moment')} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(head * 100)} aria-valuetext={head >= 1 ? t('bulletin.now') : say}
        >
          {width > 0 && lanes.map(lane => (
            <div key={`${lane.hand}/${lane.name}`} className={s.lane} style={{ '--c': hue(lane) }}>
              <b title={handName(lane.hand, lane.name, t)}>{handName(lane.hand, lane.name, t)}</b>
              <div>
                {lane.tracks.map((track, i) => (
                  <div key={i} className={s.track}>
                    {track.map((p, j) => {
                      const cls = `${p.front ? '' : s.back} ${p.id === pointed ? s.hi : ''} ${p.tone ? s[`${p.tone}Mark`] : ''}`
                      const name = p.name && p.side !== 'in' && p.from <= now && (
                        <span className={s.name} style={p.side === 'before' ? { right: inner - p.x0 + 9 } : { left: p.x1 + 9 }}>{p.name}</span>
                      )
                      return p.kind === 'bar' ? (
                        <span key={j} data-piece={p.id} className={cls}>
                          <i className={s.bar} style={{ left: p.x0, width: Math.max(0, Math.min(p.x1, (now - start) / (end - start) * inner) - p.x0 - 2) }}>{p.side === 'in' && <span>{p.name}</span>}</i>
                          {name}
                        </span>
                      ) : (
                        <span key={j} data-piece={p.id} className={cls}>
                          {(p.list || [{ x: p.x0, at: p.from }]).filter(m => m.at <= now).map((m, k) => (
                            <i key={k} className={`${s.mark} ${m.tone ? s[`${m.tone}Dot`] : ''}`} style={{ left: m.x }} />
                          ))}
                          {name}
                        </span>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className={`${s.playhead} ${head >= 1 ? s.end : ''}`} style={{ left: x(head * inner) - (head >= 1 ? 4 : 1) }} data-t={clockOf(now, lang)} />
        </div>
      </div>
      <div className={s.desk}>
        <Third id="night" tag={t('bulletin.overnight')} title={headline()} line={say} two />
        <section className={s.order} aria-label={t('bulletin.atWork')}>
          <header>
            <span>{t('bulletin.atWork')}</span>
            <button type="button" onClick={() => { if (stillNow()) { seek(1); return } if (!playing && head >= 1) setHead(0); setPointed(null); setPlaying(p => !p) }}>
              {playing ? t('bulletin.pause') : t('bulletin.replay')}
            </button>
          </header>
          <ol className={s.table}>
            {agents.slice(0, 4).map((name, i) => (
              <li key={name}><b style={{ color: HUES[i % HUES.length] }}>{name}</b><span>{outcome(name)}</span><em>{t('bulletin.hours', { count: Math.max(1, Math.round(hoursOpen(data.work, name))) })}</em></li>
            ))}
            {ci.length > 0 && <li><b style={{ color: 'var(--ci)' }}>{t('bulletin.hand.ci')}</b><span>{t('bulletin.nFailed', { count: failed })}</span><em>{t('bulletin.nPassed', { count: ci.filter(e => e.status === 'done').length })}</em></li>}
            {lanes.some(l => l.hand === 'automation') && <li><b style={{ color: 'var(--auto)' }}>{t('bulletin.hand.automation')}</b><span>{t('bulletin.tasks', { count: lanes.find(l => l.hand === 'automation').tracks.flat().length })}</span><em /></li>}
          </ol>
        </section>
      </div>
    </>
  )
}
