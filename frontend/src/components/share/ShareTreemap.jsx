import { useMemo, useState } from 'react'
import { squarify } from '../../utils/squarify'
import { isOverdue } from '../../utils/overdue'
import { useShareT } from './shareLang'
import s from './ShareTreemap.module.css'

/**
 * The share as one sheet of ground, divided: each project a block sized by the work it
 * holds, each task a cell inside it. It answers "where is the work, and in what state"
 * for the whole share at once, which the relation graph cannot — that one reads well
 * for one project and drops tasks past its cap for many. So the treemap is the overview
 * and a project block opens that project's relations.
 *
 * A task's cell is weighted by its subtasks too, so a task that is really ten pieces of
 * work takes the room of ten. Status is the colour family (ADR-0088), drawn faint, with
 * work under way the strongest; red is a failed task's fill or an overdue task's edge,
 * and nothing else.
 */

const GAP = 6          // between projects: room enough that blocks read as separate
const CELL_GAP = 1.5   // between tasks inside a project
const HEAD = 22        // a project's name strip

const FILL = {
  in_progress: ['var(--kt-status-progress)', 0.42],
  todo: ['var(--kt-status-todo)', 0.14],
  done: ['var(--kt-status-done)', 0.2],
  failed: ['var(--kt-status-failed)', 0.34],
}
const fillOf = status => FILL[status] || FILL.todo

// Rough width of a string in px at a font size: CJK glyphs are about square, the rest
// a little over half. Good enough to decide whether a label fits.
const textWidth = (str, size) => [...str].reduce((n, ch) => n + (/[⺀-鿿＀-￯]/.test(ch) ? 1 : 0.58), 0) * size

function fit(str, room, size) {
  if (textWidth(str, size) <= room) return str
  let out = ''
  for (const ch of str) {
    if (textWidth(`${out}${ch}…`, size) > room) break
    out += ch
  }
  return out ? `${out}…` : ''
}

export function treemapLayout(projects, W, H) {
  const blocks = squarify(
    projects.map(p => ({ p, value: (p.tasks || []).reduce((n, t) => n + 1 + (t.subtasks?.length || 0), 0) })),
    { x: 0, y: 0, w: W, h: H },
  )
  return blocks.map(({ item: { p }, x, y, w, h }) => {
    const box = { x: x + GAP / 2, y: y + GAP / 2, w: Math.max(0, w - GAP), h: Math.max(0, h - GAP) }
    const head = box.h > HEAD * 2 ? HEAD : 0
    const inner = { x: box.x + 3, y: box.y + head + (head ? 0 : 3), w: Math.max(0, box.w - 6), h: Math.max(0, box.h - head - (head ? 3 : 6)) }
    const cells = squarify((p.tasks || []).map(t => ({ t, value: 1 + (t.subtasks?.length || 0) })), inner)
      .map(({ item: { t }, x: cx, y: cy, w: cw, h: ch }) => ({
        t, x: cx + CELL_GAP / 2, y: cy + CELL_GAP / 2, w: Math.max(0, cw - CELL_GAP), h: Math.max(0, ch - CELL_GAP),
      }))
    return { p, box, head, cells }
  })
}

export default function ShareTreemap({ projects, bp, onOpen }) {
  const { t } = useShareT()
  const mobile = bp === 'mobile'
  const W = mobile ? 380 : 960, H = mobile ? 460 : 540
  const blocks = useMemo(() => treemapLayout(projects.filter(p => (p.tasks || []).length > 0), W, H), [projects, W, H])
  const [hover, setHover] = useState(null)
  const now = new Date()
  const statusName = st => t(`share.treemap.status.${st}`, { defaultValue: st })

  return (
    <figure className={s.root} aria-label={t('share.treemap.label')}>
      <figcaption className={s.caption}>{t('share.treemap.caption')}</figcaption>
      <svg className={s.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('share.treemap.label')}>
        {blocks.map(({ p, box, head, cells }) => {
          const done = (p.tasks || []).filter(x => x.status === 'done').length
          const active = hover === p.id
          return (
            <g key={p.id} className={s.project} data-active={active || undefined}
              onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}
              onClick={() => onOpen?.(p.id)} role="button" tabIndex={0} aria-label={t('share.treemap.open', { name: p.name })}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen?.(p.id) } }}>
              <rect className={s.block} x={box.x} y={box.y} width={box.w} height={box.h} />
              {head > 0 && (
                <text className={s.name} x={box.x + 6} y={box.y + 15}>
                  {fit(p.name, box.w - 60, 11)}
                  <tspan className={s.count} dx={6}>{`${done}/${p.tasks.length}`}</tspan>
                </text>
              )}
              {cells.map(({ t: task, x, y, w, h }) => {
                const [color, op] = fillOf(task.status)
                const late = isOverdue(task, now)
                const label = w > 46 && h > 20 ? fit(task.title || '', w - 10, 10) : ''
                return (
                  <g key={task.id}>
                    <rect x={x} y={y} width={w} height={h} fill={color} fillOpacity={op}
                      stroke={late ? 'var(--kt-status-failed)' : 'none'} strokeWidth={late ? 1.2 : 0} />
                    {label && <text className={s.task} x={x + 5} y={y + 13}>{label}</text>}
                    <title>{`${task.title} · ${statusName(task.status)}${late ? ` · ${t('share.treemap.overdue')}` : ''}${task.subtasks?.length ? ` · ${t('share.treemap.subtasks', { count: task.subtasks.length })}` : ''}`}</title>
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>
      <div className={s.key}>
        {['in_progress', 'todo', 'done', 'failed'].map(st => (
          <span key={st}><i style={{ background: fillOf(st)[0], opacity: Math.min(1, fillOf(st)[1] * 2) }} />{statusName(st)}</span>
        ))}
        <span><i className={s.lateSwatch} />{t('share.treemap.overdue')}</span>
        <span className={s.hint}>{t('share.treemap.hint')}</span>
      </div>
    </figure>
  )
}
