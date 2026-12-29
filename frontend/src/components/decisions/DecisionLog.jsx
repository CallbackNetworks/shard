import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { chainOf, decisionLanes } from '../../utils/decisionLanes'
import s from './DecisionLog.module.css'

const HUES = ['var(--lane-a)', 'var(--lane-b)', 'var(--lane-c)', 'var(--lane-d)']

/**
 * Decisions as rows with a commit graph down the side (ADR-0176).
 *
 * The trunk is what holds; a decision that was replaced hangs off it on a coloured
 * lane that runs back up to its replacement. A row opens in place, and the lines are
 * measured from the rows, so whatever a row grows to the graph still joins them.
 *
 * `variant`: 'history' has the trunk and months, 'chains' sets each chain apart on
 * one line, 'open' is what has not been settled and so has no line at all.
 */
export default function DecisionLog({ decisions, variant = 'history', projectMap, openId, onToggle, onJump, renderOpen, fresh }) {
  const { t, i18n } = useTranslation()
  const box = useRef(null)
  const rows = useRef(new Map())
  const [ys, setYs] = useState({ at: [], height: 0, small: false })
  const flat = variant !== 'history'
  const graph = useMemo(() => decisionLanes(variant === 'open' ? decisions.map(d => ({ id: d.id })) : decisions, { flat }), [decisions, variant, flat])
  const chain = useMemo(() => chainOf(decisions), [decisions])
  const sizes = useMemo(() => {
    const n = new Map()
    for (const id of chain.values()) n.set(id, (n.get(id) || 0) + 1)
    return n
  }, [chain])

  const measure = useCallback(() => {
    if (!box.current) return
    setYs({
      at: decisions.map(d => (rows.current.get(d.id)?.offsetTop ?? 0) + 22),
      height: box.current.offsetHeight,
      small: !!window.matchMedia?.('(max-width: 768px)').matches,
    })
  }, [decisions])
  useLayoutEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined' || !box.current) return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [measure, openId])

  // Lighting a chain touches a handful of rows out of hundreds, so it marks the
  // elements directly instead of drawing the whole list again on every hover.
  const light = (id) => {
    const el = box.current
    if (!el) return
    const on = id && sizes.get(chain.get(id)) > 1 ? chain.get(id) : null
    el.toggleAttribute('data-lit', !!on)
    for (const n of el.querySelectorAll('[data-chain]')) n.toggleAttribute('data-in', on === n.dataset.chain)
  }

  const step = ys.small ? 13 : 18
  const x = lane => (ys.small ? 6 : 7) + lane * step
  const gutter = flat ? 26 : x(Math.max(1, graph.width)) + (ys.small ? 14 : 24)
  const byId = useMemo(() => new Map(decisions.map(d => [d.id, d])), [decisions])
  const month = useMemo(() => new Intl.DateTimeFormat(i18n?.language, { month: 'long', year: 'numeric' }), [i18n?.language])
  const day = useMemo(() => new Intl.DateTimeFormat(i18n?.language, { month: 'short', day: 'numeric' }), [i18n?.language])

  const newest = (d) => {
    const seen = new Set()
    let cur = d
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id)
      const up = (cur.superseded_by || []).map(r => byId.get(r.id)).find(Boolean)
      if (!up) break
      cur = up
    }
    return cur
  }
  const ref = (word, target) => (
    <span key={`${word}${target.id}`} className={s.note}>
      {word} <button type="button" onClick={() => onJump?.(target.id)}>{target.title || target.name}</button>
    </span>
  )
  const note = (d) => {
    const status = d.decision_status || 'proposed'
    const up = d.superseded_by || []
    if (variant === 'open') return (d.supersedes || []).map(r => ref(t('decisions.wouldReplace'), r))
    if (status === 'deprecated') return <span className={s.note}>{t('decisions.dropped')}</span>
    if (status === 'superseded' && !up.length) return <span className={s.note}>{t('decisions.unbackedShort')}</span>
    if (up.length && !byId.has(up[0].id)) return ref(t('decisions.replacementWaiting'), up[0])
    if (variant === 'chains') return null
    if (up.length) return ref(t('decisions.now'), newest(d))
    return (d.supersedes || []).map(r => ref(t('decisions.replacedWord'), r))
  }

  const retired = d => d.decision_status === 'superseded' || d.decision_status === 'deprecated'
  const lines = ys.at.length === decisions.length
  const trunk = decisions.map((_, i) => i).filter(i => graph.lane[i] === 0)

  let heading = null
  return (
    <div ref={box} className={`${s.log} ${variant === 'chains' ? s.tight : ''}`} style={{ '--gutter': `${gutter}px` }}>
      {lines && (
        <svg className={s.graph} width={gutter} height={ys.height} aria-hidden="true">
          {variant === 'history' && trunk.length > 1 && (
            <path className={s.line} data-chain="" d={`M${x(0)} ${ys.at[trunk[0]]}V${ys.at[trunk[trunk.length - 1]]}`} stroke="var(--lane-trunk)" />
          )}
          {graph.edges.map(({ from, to, hue }) => {
            const a = x(graph.lane[from]), b = x(graph.lane[to]), y0 = ys.at[from], y1 = ys.at[to], h = Math.min(46, y1 - y0)
            return (
              <path
                key={`${decisions[from].id}-${decisions[to].id}`}
                className={`${s.line} ${decisions[from].id === fresh ? s.drawn : ''}`}
                data-chain={chain.get(decisions[from].id)}
                pathLength="1"
                d={a === b ? `M${a} ${y0}V${y1}` : `M${a} ${y0}C${a} ${y0 + h * 0.62} ${b} ${y0 + h * 0.38} ${b} ${y0 + h}V${y1}`}
                stroke={HUES[hue % HUES.length]}
              />
            )
          })}
          {decisions.map((d, i) => {
            const joined = graph.hue[i] != null, hollow = variant === 'open' || retired(d)
            const ink = joined ? HUES[graph.hue[i] % HUES.length] : 'var(--kt-faint)'
            return (
              <circle
                key={d.id} data-chain={chain.get(d.id)} cx={x(graph.lane[i])} cy={ys.at[i]}
                r={hollow ? 4 : joined ? 5 : 3.4} fill={hollow ? 'var(--kt-bg)' : ink} stroke={hollow ? ink : 'none'}
              />
            )
          })}
        </svg>
      )}
      {decisions.map((d, i) => {
        const when = d.created_at ? new Date(d.created_at) : null
        const label = variant === 'chains' ? null : when ? month.format(when) : null
        const head = label && label !== heading ? <h2 className={s.month}>{label}</h2> : null
        if (label) heading = label
        const gap = variant === 'chains' && i > 0 && chain.get(d.id) !== chain.get(decisions[i - 1].id)
        const open = openId === d.id
        return (
          <div key={d.id} className={gap ? s.apart : undefined}>
            {head}
            <article
              id={`decision-${d.id}`}
              data-ask={`decision:${d.name}`}
              ref={el => { if (el) rows.current.set(d.id, el); else rows.current.delete(d.id) }}
              className={`${s.row} ${open ? s.open : ''} ${retired(d) ? s.retired : ''}`}
              data-chain={chain.get(d.id)}
              onMouseEnter={() => light(d.id)}
              onMouseLeave={() => light(null)}
            >
              <div className={s.main}>
                <button type="button" className={s.name} aria-expanded={open} onClick={() => onToggle(d.id)}>{d.name}</button>
                {note(d)}
              </div>
              <span className={s.where}>{projectMap[d.project_id] ?? t('decisions.unfiledGroup')}</span>
              <span className={s.when}>{when ? day.format(when) : ''}</span>
              {open && <div className={s.body}>{renderOpen(d)}</div>}
            </article>
          </div>
        )
      })}
    </div>
  )
}
