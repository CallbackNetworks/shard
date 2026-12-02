import { useState } from 'react'
import useScrollReveal from './useScrollReveal'
import { relativeTime } from './utils'
import { STATUS_COLOR } from '../../constants/theme'
import s from './ShareActivity.module.css'

const DAY = 86400000

// What an entry is about, in the words a visitor would use. The log's own action
// names are the engine's vocabulary; a reader asks "did work move, was anything
// added, was anything said".
export const KINDS = [
  { key: 'progress', label: 'Progress' },
  { key: 'created', label: 'New work' },
  { key: 'comment', label: 'Discussion' },
  { key: 'decision', label: 'Decisions' },
  { key: 'automation', label: 'Automation' },
  { key: 'system', label: 'System' },
]
// Machinery: real, but not what a visitor came to read. Counted, then folded.
const QUIET = new Set(['automation', 'system'])

export function kindOf(action = '') {
  if (action.startsWith('comment.')) return 'comment'
  if (action.startsWith('decision.')) return 'decision'
  if (action.startsWith('rule.')) return 'automation'
  if (/^(task\.(status_changed|done|failed|completed|updated)|goal\.|project\.(updated|archived|complete))/.test(action)) return 'progress'
  if (action.endsWith('.created')) return 'created'
  return 'system'
}

const dayKey = iso => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dayStart = key => new Date(`${key}T00:00:00`)
const fmtDay = key => dayStart(key).toLocaleDateString('en', { month: 'short', day: 'numeric' }).toUpperCase()
const fmtTime = iso => new Date(iso).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })

function Transition({ detail }) {
  const m = /from (\w+) to (\w+)/.exec(detail || '')
  if (!m) return null
  return (
    <span className={s.transition}>
      <span style={{ color: STATUS_COLOR[m[1]] }}>{m[1].replace('_', ' ')}</span>
      <span className={s.arrow}>→</span>
      <span style={{ color: STATUS_COLOR[m[2]] }}>{m[2].replace('_', ' ')}</span>
    </span>
  )
}

/**
 * Events per day as one thin line, the shape of the live strip under the app: from
 * the oldest event shown up to today, so a quiet stretch reads as a flat line rather
 * than being cut out of the axis.
 */
export function Pulse({ entries, width = 720, height = 46 }) {
  const today = dayStart(dayKey(new Date().toISOString()))
  const first = dayStart(dayKey(entries[entries.length - 1].created_at))
  const span = Math.max(1, Math.round((today - first) / DAY))
  const counts = new Array(span + 1).fill(0)
  for (const e of entries) counts[Math.round((dayStart(dayKey(e.created_at)) - first) / DAY)] += 1
  const max = Math.max(1, ...counts)
  const pad = 4
  const x = i => pad + (i / span) * (width - pad * 2)
  const y = n => height - 2 - (n / max) * (height - 8)
  const pts = counts.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' ')
  const busiest = counts.indexOf(max)
  const fmt = d => d.toLocaleDateString('en', { month: 'short', day: 'numeric' }).toUpperCase()

  return (
    <div className={s.pulse}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`${x(0)},${height} ${pts} ${x(span)},${height}`} fill="rgba(var(--kt-ink-rgb), 0.06)" />
        <polyline points={pts} fill="none" stroke="rgba(var(--kt-ink-rgb), 0.75)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className={s.axis}>
        <span>{fmt(first)}</span>
        <span>BUSIEST {fmt(new Date(first.getTime() + busiest * DAY))} · {max}</span>
        <span>TODAY</span>
      </div>
    </div>
  )
}

// Back-to-back entries saying the same thing — an agent posting fourteen comments in
// one run — are one row with a count, not fourteen identical lines.
export function collapse(entries) {
  const out = []
  for (const e of entries) {
    const last = out[out.length - 1]
    if (last && last.entry.action === e.action && last.entry.detail === e.detail) {
      last.n += 1
      last.projects.add(e.project_id)
    } else {
      out.push({ entry: e, n: 1, projects: new Set([e.project_id]) })
    }
  }
  return out
}

function Entry({ item, names }) {
  const { entry, n, projects } = item
  const kind = kindOf(entry.action)
  const where = [...projects].map(id => names.get(id)).filter(Boolean)
  return (
    <div className={s.entry} data-kind={kind}>
      <span className={s.time}>{fmtTime(entry.created_at)}</span>
      <div className={s.copy}>
        <div className={s.detail}>
          {entry.detail || entry.action}
          {n > 1 && <b className={s.times}>×{n}</b>}
        </div>
        <div className={s.meta}>
          <span className={s.kind}>{KINDS.find(k => k.key === kind).label}</span>
          <Transition detail={entry.detail} />
          {where.length > 2 ? <span>{where.length} projects</span> : where.map(w => <span key={w}>{w}</span>)}
          {entry.actor && !entry.actor.startsWith('visitor:') && <span>{entry.actor}</span>}
        </div>
      </div>
    </div>
  )
}

function Day({ day, entries, names, only }) {
  const [showQuiet, setShowQuiet] = useState(false)
  if (only) entries = entries.filter(e => kindOf(e.action) === only)
  if (entries.length === 0) return null
  const loud = only ? entries : entries.filter(e => !QUIET.has(kindOf(e.action)))
  const quiet = only ? [] : entries.filter(e => QUIET.has(kindOf(e.action)))
  const shown = showQuiet ? entries : loud
  return (
    <div className={s.day}>
      <div className={s.dayHead}>
        <b>{fmtDay(day)}</b>
        <span>{relativeTime(entries[0].created_at)}</span>
        <span>{entries.length} event{entries.length === 1 ? '' : 's'}</span>
      </div>
      {collapse(shown).map((item, i) => <Entry key={i} item={item} names={names} />)}
      {quiet.length > 0 && (
        <button type="button" className={s.quietToggle} onClick={() => setShowQuiet(v => !v)}>
          {showQuiet ? 'Hide automation & system events' : `+ ${quiet.length} automation & system event${quiet.length === 1 ? '' : 's'}`}
        </button>
      )}
    </div>
  )
}

// What a visitor is shown: a share being viewed is not news to the person viewing it.
export function publicActivity(activity) {
  return (activity || []).filter(a => a.action !== 'share.viewed' && a.created_at)
}

export default function ShareActivityFeed({ activity, projects = [] }) {
  const [ref, visible] = useScrollReveal(0.1)
  const [only, setOnly] = useState(null)

  const filtered = publicActivity(activity)
  if (filtered.length === 0) return null

  const names = projects.length > 1 ? new Map(projects.map(p => [p.id, p.name])) : new Map()

  const byDay = new Map()
  const perKind = {}
  for (const e of filtered) {
    const d = dayKey(e.created_at)
    if (!byDay.has(d)) byDay.set(d, [])
    byDay.get(d).push(e)
    const k = kindOf(e.action)
    perKind[k] = (perKind[k] || 0) + 1
  }
  const days = [...byDay.keys()].sort().reverse()

  return (
    <div ref={ref} className={visible ? `${s.wrap} ${s.visible}` : s.wrap}>
      <div className={s.head}>
        <div className={s.total}>
          <b>{filtered.length}</b>
          <span>events<br />latest {relativeTime(filtered[0].created_at)}</span>
        </div>
        <Pulse entries={filtered} />
      </div>
      <div className={s.kinds}>
        {KINDS.filter(k => perKind[k.key]).map(k => (
          <button
            key={k.key}
            type="button"
            aria-pressed={only === k.key}
            className={QUIET.has(k.key) ? `${s.kindFilter} ${s.quietKind}` : s.kindFilter}
            onClick={() => setOnly(only === k.key ? null : k.key)}
          >
            <b>{perKind[k.key]}</b> {k.label}
          </button>
        ))}
      </div>
      <div className={s.list}>
        {days.map(d => <Day key={d} day={d} entries={byDay.get(d)} names={names} only={only} />)}
      </div>
    </div>
  )
}
