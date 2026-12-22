import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DARK, STATUS_COLOR, PRIORITY } from '../constants/theme'
import { isOverdue as taskIsOverdue, countOverdue, isDueWithin } from '../utils/overdue'
import { isDoneToday, nextUpReason, DUE_SOON_DAYS } from '../utils/commandCenter'
import { formatTimestamp } from '../utils/datetime'
import { nodeHref, taskHref } from '../utils/nodeHref'
import { useNodeTypeMap } from '../hooks/useNodeTypeMap'
import { StatusIcon } from './TaskIcons'
import l from './overview/TaskLines.module.css'
import QuickAddTask from './overview/QuickAddTask'
import PinButton from './overview/PinButton'

export const FONT = 'var(--kt-body)'
export const BG   = '#121212'
export const LINE = 'rgba(var(--kt-ink-rgb), 0.06)'
export const DIM  = 'var(--kt-faint)'
export const MID  = 'var(--kt-muted)'
export const HI   = 'var(--kt-ink)'

// Preference-aware timestamp (relative vs. absolute, 12/24h). See utils/datetime.
const relativeTime = formatTimestamp

// Pin storage moved to components/overview/pinnedProjects (re-exported for Dashboard).
export { getPinnedIds, togglePin } from './overview/pinnedProjects'

// The active i18n locale, not a hardcoded 'en': the whole page translates and
// then printed "Jul 22" beside it (ADR-0088).
function formatDate(dateStr, locale) {
  if (!dateStr) return null
  return new Date(dateStr).toLocaleDateString(locale || undefined, { month: 'short', day: 'numeric' })
}

export function urgencyScore(project) {
  const tasks = project.tasks || []
  if (!tasks.length) return 0
  const total   = tasks.length
  const failed  = tasks.filter(t => t.status === 'failed').length
  const highIp  = tasks.filter(t => t.priority === 'high' && t.status === 'in_progress').length
  const overdue = countOverdue(tasks)
  return Math.min(1, (failed * 2 + highIp * 1.5 + overdue * 1.2) / (total * 2))
}

export function urgencyColor(u) {
  if (u > 0.55) return STATUS_COLOR.failed
  if (u > 0.28) return 'var(--kt-late)'
  if (u > 0.08) return 'var(--kt-ink)'
  return 'var(--kt-muted)'
}

export function useCountUp(target, ms = 700) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!target) { setV(0); return }
    const t0 = Date.now()
    const id = setInterval(() => {
      const p = Math.min(1, (Date.now() - t0) / ms)
      setV(Math.round((1 - Math.pow(1 - p, 3)) * target))
      if (p >= 1) clearInterval(id)
    }, 16)
    return () => clearInterval(id)
  }, [target, ms])
  return v
}

/* ── Bar — flat parallelogram progress bar ─────────────────────────── */
export function Bar({ pct, color, height = 5, bg = 'rgba(var(--kt-ink-rgb), 0.05)' }) {
  const anim = useCountUp(pct)
  return (
    <div style={{
      width: '100%', height, background: bg,
      position: 'relative',
    }}>
      <div style={{
        position: 'absolute', left: 0, top: 0, height: '100%',
        width: `${anim}%`, background: color,
        transition: 'width 0.04s linear',

      }} />
    </div>
  )
}

/* ── Stacked bar — parallelogram ───────────────────────────────────── */
export function StackedBar({ done, active, failed, total, height = 14 }) {
  const pDone   = total ? (done   / total) * 100 : 0
  const pActive = total ? (active / total) * 100 : 0
  const pFailed = total ? (failed / total) * 100 : 0
  const d = useCountUp(Math.round(pDone))
  const a = useCountUp(Math.round(pActive))
  const f = useCountUp(Math.round(pFailed))
  return (
    <div style={{ width: '100%', height, display: 'flex', background: 'rgba(var(--kt-ink-rgb), 0.076)' }}>
      <div style={{ width: `${d}%`, height: '100%', background: STATUS_COLOR.done, transition: 'width 0.04s' }} />
      <div style={{ width: `${a}%`, height: '100%', background: STATUS_COLOR.in_progress, transition: 'width 0.04s' }} />
      <div style={{ width: `${f}%`, height: '100%', background: STATUS_COLOR.failed, transition: 'width 0.04s' }} />
    </div>
  )
}

/* ── Label — skewed badge ──────────────────────────────────────────── */
export function Label({ children, color }) {
  return (
    <span style={{
      display: 'inline-block',
      fontSize: 12, fontWeight: 500, color,
      background: `${color}18`,
      border: `1px solid ${color}44`,
      padding: '2px 7px',
      transform: 'skewX(-6deg)',
    }}>
      <span style={{ display: 'inline-block', transform: 'skewX(6deg)' }}>{children}</span>
    </span>
  )
}

/* ── Tab button — parallelogram ────────────────────────────────────── */
export function TabBtn({ label, active, onClick }) {
  return (
    <button onClick={onClick} style={{
      background: active ? 'color-mix(in srgb, var(--kt-hit) 10%, transparent)' : 'transparent',
      border: 'none',
      borderTop: `2px solid ${active ? DARK.success : 'transparent'}`,
      cursor: 'pointer',
      padding: '8px 18px',
      fontSize: 13, fontWeight: 500,
      color: active ? HI : DIM,
      transform: 'skewX(-6deg)',
      transition: 'color 0.15s, background 0.15s',
      fontFamily: FONT,
      outline: 'none',
    }}>
      <span style={{ display: 'inline-block', transform: 'skewX(6deg)' }}>{label}</span>
    </button>
  )
}

/* ── Glass panel wrapper ───────────────────────────────────────────── */
function GlassRow({ children, style }) {
  return <div style={{ padding: '16px 0 18px', borderTop: '1px solid var(--kt-line)', ...style }}>{children}</div>
}

/* ── ViewProgress ──────────────────────────────────────────────────── */
export function ViewProgress({ projects, pinned, onTogglePin }) {
  return (
    <div style={{ paddingTop: 8 }}>
      {projects.map(p => {
        const pct     = Math.round(p.progress || 0)
        const u       = urgencyScore(p)
        const color   = urgencyColor(u)
        const tasks   = p.tasks || []
        const done    = tasks.filter(t => t.status === 'done').length
        const total   = p.total_tasks || 0
        const overdue = countOverdue(tasks)
        return (
          <GlassRow key={p.id}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <PinButton projectId={p.id} pinned={pinned} onToggle={onTogglePin} />
                <span style={{
                  fontSize: 16, color: HI,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {p.name}
                </span>
                {overdue > 0 && <Label color={STATUS_COLOR.failed}>! {overdue} overdue</Label>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                <span style={{ fontSize: 13, color: 'var(--kt-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {relativeTime(p.updated_at)}
                </span>
                <span style={{ fontSize: 24, fontWeight: 500, color, letterSpacing: '-0.04em', lineHeight: 1 }}>
                  {pct}<span style={{ fontSize: 13, fontWeight: 500, color: DIM }}>%</span>
                </span>
                <span style={{ fontSize: 13, color: DIM }}>{done}/{total}</span>
              </div>
            </div>
            {p.description && (
              <div style={{
                fontSize: 13, color: 'var(--kt-muted)', marginBottom: 8,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 500,
              }}>
                {p.description}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1 }}><Bar pct={pct} color={color} height={6} /></div>
              <QuickAddTask projectId={p.id} />
            </div>
          </GlassRow>
        )
      })}
    </div>
  )
}

/* ── ViewHealth ────────────────────────────────────────────────────── */
export function ViewHealth({ projects, pinned, onTogglePin }) {
  const { t } = useTranslation()
  const legend = [
    [STATUS_COLOR.done, t('overview.colDone')],
    [STATUS_COLOR.in_progress, t('overview.colActive')],
    [STATUS_COLOR.failed, t('overview.colFailed')],
  ]
  return (
    <div style={{ paddingTop: 8 }}>
      <div style={{ display: 'flex', gap: 20, paddingBottom: 14, marginBottom: 4 }}>
        {legend.map(([c, l]) => (
          <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: DIM, fontWeight: 500 }}>
            <span style={{ width: 12, height: 4, background: c }} />{l}
          </span>
        ))}
      </div>
      {projects.map(p => {
        const tasks   = p.tasks || []
        const done    = tasks.filter(t => t.status === 'done').length
        const active  = tasks.filter(t => t.status === 'in_progress').length
        const failed  = tasks.filter(t => t.status === 'failed').length
        const total   = p.total_tasks || 0
        const u       = urgencyScore(p)
        const color   = urgencyColor(u)
        const uLabel  = t(u > 0.55 ? 'overview.urgent' : u > 0.28 ? 'overview.warning' : u > 0.08 ? 'overview.caution' : 'overview.healthy')
        return (
          <GlassRow key={p.id}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <PinButton projectId={p.id} pinned={pinned} onToggle={onTogglePin} />
                <span style={{ fontSize: 16, color: HI, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {p.name}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                <span style={{ fontSize: 13, color: 'var(--kt-muted)', fontVariantNumeric: 'tabular-nums' }}>{relativeTime(p.updated_at)}</span>
                <span style={{ fontSize: 13, color: DIM }}>{total} tasks</span>
                <Label color={color}>{uLabel}</Label>
              </div>
            </div>
            {p.description && (
              <div style={{
                fontSize: 13, color: 'var(--kt-muted)', marginBottom: 8,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 500,
              }}>
                {p.description}
              </div>
            )}
            <StackedBar done={done} active={active} failed={failed} total={total} height={12} />
            <div style={{ display: 'flex', gap: 20, marginTop: 10 }}>
              {[[STATUS_COLOR.done, done, 'done'], [STATUS_COLOR.in_progress, active, 'active'], [STATUS_COLOR.failed, failed, 'failed']].map(([c, n, l]) => (
                <span key={l} style={{ fontSize: 13, color: n > 0 ? c : 'rgba(var(--kt-ink-rgb), 0.15)', fontWeight: 500 }}>
                  {n} <span style={{ fontWeight: 400, opacity: 0.6 }}>{l}</span>
                </span>
              ))}
            </div>
          </GlassRow>
        )
      })}
    </div>
  )
}

/* ── ViewTasks ─────────────────────────────────────────────────────── */

/**
 * Which slice of the work a stat card asked for (ADR-0147).
 *
 * The Overview's numbers are the entry points people actually click — "12 overdue"
 * is a question, and before this the answer was a number you could look at and not
 * follow. Each key is one card, and `overdue` reads `utils/overdue` rather than
 * spelling the rule out again: it has one definition (ADR-0089) and this would have
 * been the twelfth copy.
 */
const TASK_SLICES = {
  overdue: (t) => taskIsOverdue(t),
  active: (t) => t.status !== 'done' && t.status !== 'failed',
  failed: (t) => t.status === 'failed',
  in_progress: (t) => t.status === 'in_progress',
  done: (t) => t.status === 'done',
  // The Overview's two time-bound counts (ADR-0173). Same predicates the counts
  // use, imported rather than restated, so the number and the list cannot differ.
  due_week: (t) => isDueWithin(t, DUE_SOON_DAYS),
  done_today: (t) => isDoneToday(t),
  // Everything Next up ranks, not only the seven it shows (ADR-0174).
  next_up: (t) => nextUpReason(t) != null,
}

/**
 * Every task of every live project, or the slice a count linked to, as rows that go
 * straight to the work (ADR-0147, ADR-0176).
 */
export function ViewTasks({ projects, only = 'all' }) {
  const { t, i18n } = useTranslation()
  const typeByKey = useNodeTypeMap()
  const slice = TASK_SLICES[only]
  return (
    <div>
      {projects.map(p => {
        const all = p.tasks || []
        // The slice is applied before the nesting, not after: narrowing to "overdue"
        // and then keeping only top-level tasks would drop every overdue subtask,
        // which is exactly the class of vanishing work ADR-0094 fixed.
        const rows = slice
          ? all.filter(slice).map(task => [task, 0])
          : all.filter(task => !task.parent_id).flatMap(task => [[task, 0], ...all.filter(sub => sub.parent_id === task.id).map(sub => [sub, 1])])
        // A project with nothing in the slice would be a heading over no rows.
        if (rows.length === 0) return null
        return (
          <section key={p.id} className={l.group}>
            <h2><Link to={nodeHref({ id: p.id, type: 'project' }, typeByKey)}>{p.name}</Link> <span>{rows.length}</span></h2>
            {rows.map(([task, depth]) => {
              const late = taskIsOverdue(task) ? Math.max(1, Math.floor((Date.now() - new Date(task.due_date).getTime()) / 864e5)) : 0
              return (
                <Link key={task.id} to={taskHref({ ...task, projectId: p.id })} className={`${l.row} ${task.priority === 'high' ? l.high : ''} ${task.status === 'done' ? l.done : ''}`} style={{ '--depth': depth }}>
                  <StatusIcon status={task.status} />
                  <span className={l.title}>{task.title}</span>
                  <span className={l.prio}>{PRIORITY[task.priority] ? t(PRIORITY[task.priority].labelKey) : task.priority}</span>
                  <span className={l.due}>{formatDate(task.due_date, i18n.language)}</span>
                  <span className={l.late}>{late > 0 ? t('scene.days', { count: late }) : ''}</span>
                </Link>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}

/* ── ViewCompare ───────────────────────────────────────────────────── */
export function ViewCompare({ projects }) {
  const { t } = useTranslation()
  const cols = ['overview.colTotal', 'overview.colDone', 'overview.colActive', 'overview.colFailed', 'overview.colOverdue', 'overview.colPct'].map(k => t(k))
  return (
    <div style={{ paddingTop: 8 }}>
      {/* Header */}
      <div style={{
        display: 'grid', gridTemplateColumns: '1fr repeat(6, 52px)',
        padding: '8px 0',

        marginBottom: 4,
      }}>
        <span style={{ fontSize: 12, color: DIM, fontWeight: 500 }}>{t('overview.colProject')}</span>
        {cols.map(c => (
          <span key={c} style={{ fontSize: 12, color: DIM, fontWeight: 500, textAlign: 'right' }}>{c}</span>
        ))}
      </div>
      {projects.map(p => {
        const tasks   = p.tasks || []
        const done    = tasks.filter(t => t.status === 'done').length
        const active  = tasks.filter(t => t.status === 'in_progress').length
        const failed  = tasks.filter(t => t.status === 'failed').length
        const overdue = countOverdue(tasks)
        const total   = p.total_tasks || 0
        const pct     = Math.round(p.progress || 0)
        const u       = urgencyScore(p)
        const color   = urgencyColor(u)
        const vals    = [total, done, active, failed, overdue, `${pct}%`]
        const vColors = [MID, STATUS_COLOR.done, STATUS_COLOR.in_progress, failed > 0 ? STATUS_COLOR.failed : DIM, overdue > 0 ? STATUS_COLOR.failed : DIM, color]
        return (
          <GlassRow key={p.id} style={{ padding: '12px 0' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr repeat(6, 52px)', alignItems: 'center' }}>
              <span style={{
                fontSize: 16, color: HI, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {p.name}
              </span>
              {vals.map((v, i) => (
                <span key={i} style={{ fontSize: 15, fontWeight: 500, color: vColors[i], textAlign: 'right', letterSpacing: '-0.02em' }}>{v}</span>
              ))}
            </div>
          </GlassRow>
        )
      })}
    </div>
  )
}
