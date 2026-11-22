import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { DECISION_STATUS_COLORS as STATUS_COLORS } from '../../constants/theme'
import { relativeTime } from './utils'
import s from './ShareDecisionGraph.module.css'

const MIN_COL = 170
const SINGLE_W = 270
const MAX_COL = 320
const ROW_H = 58
const PAD_X = 28
const LANE_PAD = 16
const WORK_H = 40
const WORK_W = 200

// Every arrow points the way time and reasoning run — left to right, from what came
// first to what stands now. Told apart by stroke pattern, never hue: the page spends
// colour on status (ADR-0088). Only a conflict gets weight, being the one relation that
// is a problem rather than a fact.
export const RELATIONS = [
  { rel: 'supersedes', label: 'replaced by', dash: null, arrow: true },
  { rel: 'requires', label: 'premise of', dash: '6 4', arrow: true },
  { rel: 'conflicts_with', label: 'contradicts', dash: null, arrow: false },
  { rel: 'governs', label: 'decides', dash: '1.5 4', arrow: true },
]
const BY_REL = Object.fromEntries(RELATIONS.map(r => [r.rel, r]))

const DECISION_RELS = ['supersedes', 'superseded_by', 'requires', 'required_by', 'conflicts_with']
const RETIRED = new Set(['superseded', 'deprecated'])
const time = d => (d.created_at ? new Date(d.created_at).getTime() : 0)

/**
 * What a focus on one project draws: its own decisions in full, the decisions elsewhere
 * that they touch directly — kept, so a premise held by another project is not cut off,
 * but marked `outside` and stripped of every relation not touching the focus — and
 * nothing else. `omitted` counts the linked records left out, so absence is stated.
 */
export function focusSubset(decisions, focusProjectId) {
  if (!focusProjectId) return { shown: decisions, outside: new Set(), omitted: 0 }
  const byId = new Map(decisions.map(d => [d.id, d]))
  const inFocus = decisions.filter(d => d.project_id === focusProjectId)
  const focusIds = new Set(inFocus.map(d => d.id))
  const outside = new Set()
  for (const d of inFocus) {
    for (const rel of DECISION_RELS) {
      for (const ref of d[rel] || []) if (byId.has(ref.id) && !focusIds.has(ref.id)) outside.add(ref.id)
    }
  }
  const neighbours = [...outside].map(id => {
    const d = byId.get(id)
    const trimmed = Object.fromEntries(DECISION_RELS.map(rel => [rel, (d[rel] || []).filter(r => focusIds.has(r.id))]))
    return { ...d, ...trimmed, governs: [] }
  })
  const shown = [...inFocus, ...neighbours]
  const shownIds = new Set(shown.map(d => d.id))
  const linked = d => DECISION_RELS.some(rel => (d[rel] || []).length) || (d.governs || []).length
  const omitted = decisions.filter(d => !shownIds.has(d.id) && linked(d)).length
  return { shown, outside, omitted }
}

/**
 * One lane per group of connected decisions. Production's decisions do not form one
 * structure: they form twenty-odd short, unrelated chains — mostly "this replaced that" —
 * and laying all of them out on one shared set of columns put every chain's oldest record
 * in one column and every chain's newest in another, so no chain could be read on its
 * own. A lane is one chain: left is where it started, right is where it stands, the work
 * it decides hangs underneath. Lanes are ordered by their latest record, newest on top.
 */
export function layoutLanes(decisions, width) {
  const byId = new Map(decisions.map(d => [d.id, d]))
  const edges = []
  const seen = new Set()
  const push = (rel, from, to, extra = {}) => {
    const key = `${rel}:${from}:${to}`
    if (seen.has(key)) return
    seen.add(key)
    edges.push({ rel, from, to, ...extra })
  }
  for (const d of decisions) {
    // Stored as "newer supersedes older" / "conclusion requires premise"; drawn from
    // the older or underlying one to the one that came of it.
    for (const r of d.supersedes || []) if (byId.has(r.id)) push('supersedes', r.id, d.id)
    for (const r of d.requires || []) if (byId.has(r.id)) push('requires', r.id, d.id)
    for (const r of d.conflicts_with || []) {
      if (!byId.has(r.id)) continue
      const [a, b] = [d.id, r.id].sort()
      push('conflicts_with', a, b)
    }
    for (const r of d.governs || []) push('governs', d.id, `work:${r.id}`, { ref: r })
  }

  const linked = new Set(edges.flatMap(e => [e.from, e.to]).filter(id => byId.has(id)))

  // Connected groups, over decision-to-decision edges only.
  const parent = new Map([...linked].map(id => [id, id]))
  const find = id => (parent.get(id) === id ? id : find(parent.get(id)))
  for (const e of edges) if (byId.has(e.from) && byId.has(e.to)) parent.set(find(e.from), find(e.to))
  const groups = new Map()
  for (const id of linked) {
    const root = find(id)
    if (!groups.has(root)) groups.set(root, [])
    groups.get(root).push(byId.get(id))
  }

  // Depth along the directed edges: how many steps from where the chain began.
  const before = new Map()
  for (const e of edges) {
    if (e.rel !== 'supersedes' && e.rel !== 'requires') continue
    if (!before.has(e.to)) before.set(e.to, [])
    before.get(e.to).push(e.from)
  }
  const depthCache = new Map()
  const depthOf = (id, guard = new Set()) => {
    if (depthCache.has(id)) return depthCache.get(id)
    if (guard.has(id)) return 0
    guard.add(id)
    const prior = before.get(id) || []
    const depth = prior.length ? 1 + Math.max(...prior.map(p => depthOf(p, guard))) : 0
    guard.delete(id)
    depthCache.set(id, depth)
    return depth
  }

  const lanes = [...groups.values()]
    .map(members => ({ members, latest: Math.max(...members.map(time)) }))
    .sort((a, b) => b.latest - a.latest)
  const chains = lanes.filter(l => l.members.length > 1)
  const singles = lanes.filter(l => l.members.length === 1)

  const nodes = []
  const dividers = []
  let top = 0

  // Work a decision governs, hung under it from `startY` — side by side in a chain's
  // lane, where `cursor.x` keeps one owner's work from landing on the next one's, or
  // stacked in a single decision's cell. Returns the height used.
  const hangWork = (owner, startY, cursor = null) => {
    const work = edges.filter(e => e.rel === 'governs' && e.from === owner.id)
    work.forEach((e, i) => {
      const x = cursor ? Math.max(cursor.x, owner.x + 14) : owner.x + 14
      const y = cursor ? startY : startY + i * WORK_H
      nodes.push({ id: e.to, kind: 'work', name: e.ref.title, type: e.ref.type, x, y, w: WORK_W - 16, h: WORK_H - 8 })
      if (cursor) cursor.x = x + WORK_W
    })
    return work.length ? (cursor ? 1 : work.length) * WORK_H : 0
  }

  for (const lane of chains) {
    // Each chain sizes its own columns: a two-record chain should not be squeezed into
    // the width the longest chain on the page needs.
    const depth = Math.max(...lane.members.map(d => depthOf(d.id)))
    const colW = Math.min(MAX_COL, Math.max(MIN_COL, (width - PAD_X) / (depth + 1)))
    const cols = new Map()
    for (const d of lane.members) {
      const k = depthOf(d.id)
      if (!cols.has(k)) cols.set(k, [])
      cols.get(k).push(d)
    }
    const tallest = Math.max(...[...cols.values()].map(col => col.length))
    const laneTop = top + LANE_PAD
    const laneNodes = []
    for (const [k, col] of cols) {
      col.sort((a, b) => time(a) - time(b))
      col.forEach((d, i) => {
        laneNodes.push({
          id: d.id, kind: 'decision', decision: d, name: d.name, status: d.decision_status || 'proposed',
          x: PAD_X + k * colW, y: laneTop + i * ROW_H, w: colW - 56, h: ROW_H - 14,
        })
      })
    }
    // Where the chain stands now: the last record in it that still holds.
    const live = laneNodes.filter(n => !RETIRED.has(n.status))
    const lastCol = Math.max(-1, ...live.map(n => n.x))
    for (const n of laneNodes) n.current = n.x === lastCol && !RETIRED.has(n.status)
    nodes.push(...laneNodes)

    const workTop = laneTop + tallest * ROW_H + 6
    let workH = 0
    const cursor = { x: -Infinity }
    for (const n of [...laneNodes].sort((a, b) => a.x - b.x)) workH = Math.max(workH, hangWork(n, workTop, cursor))
    top = (workH ? workTop + workH : laneTop + tallest * ROW_H - 6) + LANE_PAD
    dividers.push({ y: top })
  }

  // A record linked only to the work it decides has no history to lay out left to right,
  // so a lane each would spend a full row on one name. They share rows instead, newest
  // first, under a label saying what they are.
  if (singles.length) {
    if (!chains.length) dividers.pop()
    else dividers[dividers.length - 1].label = 'Single decisions and the work they decide'
    const perRow = Math.max(1, Math.floor((width - PAD_X) / SINGLE_W))
    const cellW = (width - PAD_X) / perRow
    for (let i = 0; i < singles.length; i += perRow) {
      const rowTop = top + LANE_PAD + (chains.length && i === 0 ? 14 : 0)
      let rowH = 0
      singles.slice(i, i + perRow).forEach((lane, j) => {
        const d = lane.members[0]
        const n = {
          id: d.id, kind: 'decision', decision: d, name: d.name, status: d.decision_status || 'proposed',
          x: PAD_X + j * cellW, y: rowTop, w: cellW - 40, h: ROW_H - 14,
        }
        nodes.push(n)
        rowH = Math.max(rowH, ROW_H - 8 + hangWork(n, rowTop + ROW_H - 8))
      })
      top = rowTop + rowH
    }
    top += LANE_PAD
  } else {
    dividers.pop()
  }

  const byNode = new Map(nodes.map(n => [n.id, n]))
  const links = edges
    .filter(e => byNode.has(e.from) && byNode.has(e.to))
    .map(e => ({ ...e, source: byNode.get(e.from), target: byNode.get(e.to) }))
  const right = Math.max(width, ...nodes.map(n => n.x + n.w + PAD_X))
  return { nodes, links, dividers, width: right, height: top, lanes: chains.length, singles: singles.length, unlinked: decisions.length - linked.size }
}

// Lines leave and enter at the text, not at a box: `widths` is each name's measured
// extent, so an edge starts where the words end.
function linkPath(link, widths) {
  const { source: a, target: b, rel } = link
  if (rel === 'governs') {
    // Down the gutter left of the decision, then across to the work beneath it.
    const x1 = a.x - 8
    const y1 = a.y + 9
    const x2 = b.x + 14
    const y2 = b.y - 4
    return `M ${a.x - 2} ${y1} L ${x1} ${y1} L ${x1} ${y2 - 14} C ${x1} ${y2 - 4} ${x2} ${y2 - 18} ${x2} ${y2}`
  }
  const ay = a.y + 9
  const by = b.y + 9
  if (Math.abs(a.x - b.x) < 1) {
    // Same column: bow out to the left through the gutter, clear of the names.
    const x = a.x - 10
    const bow = Math.min(PAD_X - 4, 8 + Math.abs(ay - by) * 0.12)
    return `M ${x} ${ay} C ${x - bow} ${ay} ${x - bow} ${by} ${x} ${by}`
  }
  const x1 = a.x + Math.min(widths[a.id] ?? a.w, a.w) + 8
  const x2 = b.x - 10
  const k = Math.max(20, (x2 - x1) / 2)
  return `M ${x1} ${ay} C ${x1 + k} ${ay} ${x2 - k} ${by} ${x2} ${by}`
}

function Swatch({ rel }) {
  const r = BY_REL[rel]
  return (
    <svg width="26" height="8" aria-hidden="true">
      <line
        x1="1" y1="4" x2={r.arrow ? 19 : 25} y2="4"
        className={rel === 'conflicts_with' ? `${s.line} ${s.conflict}` : rel === 'governs' ? `${s.line} ${s.governs}` : s.line}
        strokeDasharray={r.dash || undefined}
      />
      {r.arrow && <path d="M 19 1 L 25 4 L 19 7 z" className={s.head} />}
    </svg>
  )
}

/** The decision graph as text: one lane per chain, names and the lines between them. */
export default function ShareDecisionGraph({ decisions, projectMap = {}, selectedId, onSelect, outside = new Set(), focused = false }) {
  const wrapRef = useRef(null)
  const nameRefs = useRef(new Map())
  const [width, setWidth] = useState(880)
  const [widths, setWidths] = useState({})

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const g = useMemo(() => layoutLanes(decisions, width), [decisions, width])

  useLayoutEffect(() => {
    const next = {}
    for (const [id, el] of nameRefs.current) if (el) next[id] = el.offsetWidth
    setWidths(prev => (Object.keys(next).every(k => prev[k] === next[k]) && Object.keys(prev).length === Object.keys(next).length ? prev : next))
  }, [g])

  const touched = useMemo(() => {
    if (!selectedId) return null
    const ids = new Set([selectedId])
    for (const l of g.links) {
      if (l.from === selectedId) ids.add(l.to)
      if (l.to === selectedId) ids.add(l.from)
    }
    return ids
  }, [g.links, selectedId])
  const muted = id => !!touched && !touched.has(id)
  const present = new Set(g.links.map(l => l.rel))
  // The newest record that still holds, among those the focus owns — where the thinking
  // stands now. A record already replaced is never "latest", however recent.
  const latestId = g.nodes
    .filter(n => n.kind === 'decision' && !outside.has(n.id) && !RETIRED.has(n.status))
    .reduce((best, n) => (!best || time(n.decision) > time(best.decision) ? n : best), null)?.id

  return (
    <div className={s.root}>
      <div className={s.legend}>
        {RELATIONS.filter(r => present.has(r.rel)).map(r => (
          <span key={r.rel}><Swatch rel={r.rel} />{r.label}</span>
        ))}
        <span className={s.hint}>left: where it started · right: where it stands · newest chains first</span>
      </div>
      <div ref={wrapRef} className={s.scroll}>
        <div className={s.canvas} style={{ width: g.width, height: g.height }}>
          {g.dividers.map(d => (
            <span key={d.y} className={s.divider} style={{ top: d.y }}>{d.label && <em>{d.label}</em>}</span>
          ))}
          <svg className={s.svg} width={g.width} height={g.height} aria-hidden="true">
            <defs>
              <marker id="kt-sdg-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M 0 0 L 8 4 L 0 8 z" className={s.head} />
              </marker>
            </defs>
            {g.links.map(l => (
              <path
                key={`${l.rel}-${l.from}-${l.to}`}
                d={linkPath(l, widths)}
                className={[
                  s.line,
                  l.rel === 'conflicts_with' ? s.conflict : '',
                  l.rel === 'governs' ? s.governs : '',
                  muted(l.from) || muted(l.to) ? s.dim : '',
                  touched && !muted(l.from) && !muted(l.to) ? s.lit : '',
                ].filter(Boolean).join(' ')}
                strokeDasharray={BY_REL[l.rel].dash || undefined}
                markerEnd={BY_REL[l.rel].arrow ? 'url(#kt-sdg-arrow)' : undefined}
              />
            ))}
          </svg>

          {g.nodes.map(n => {
            const isDecision = n.kind === 'decision'
            const color = isDecision ? (STATUS_COLORS[n.status] || STATUS_COLORS.proposed).color : null
            return (
              <button
                key={n.id}
                type="button"
                title={n.name}
                className={[
                  s.node,
                  isDecision ? '' : s.work,
                  isDecision && RETIRED.has(n.status) ? s.retired : '',
                  outside.has(n.id) ? s.outside : '',
                  muted(n.id) ? s.dim : '',
                  n.id === selectedId ? s.selected : '',
                ].filter(Boolean).join(' ')}
                style={{ left: n.x, top: n.y, width: n.w }}
                onClick={() => isDecision && onSelect(n.id)}
                disabled={!isDecision}
              >
                <span className={s.name}>
                  <span ref={el => nameRefs.current.set(n.id, el)} className={s.nameText}>
                    {isDecision && <i style={{ background: color }} />}
                    {n.name}
                  </span>
                </span>
                <span className={s.meta}>
                  {n.id === latestId && <b className={s.latest}>Latest</b>}
                  {n.current && n.id !== latestId && <b className={s.current}>Current</b>}
                  {isDecision
                    ? [
                        n.status,
                        relativeTime(n.decision.created_at),
                        (!focused || outside.has(n.id)) && projectMap[n.decision.project_id],
                      ].filter(Boolean).join(' · ')
                    : n.type || 'work'}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
