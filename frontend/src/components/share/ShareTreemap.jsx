import { useId, useMemo, useState } from 'react'
import { squarify } from '../../utils/squarify'
import { isOverdue } from '../../utils/overdue'
import { useShareT } from './shareLang'
import s from './ShareTreemap.module.css'

/**
 * The share as a survey plat: each project a parcel sized by the work it holds, each
 * task a lot inside it, numbered the way a plat numbers them (parcel 2, lot 2.04). It
 * answers "where is the work, and in what state" for the whole share at once, which
 * the relation graph cannot — that one reads well for one project and drops tasks past
 * its cap for many. So this is the overview and a parcel opens that project's relations.
 *
 * A lot is weighted by its subtasks too, so a task that is really ten pieces of work
 * takes the room of ten. State is drawn as a plat draws land use, in hatching rather
 * than fills: done is a single hatch, work under way a cross-hatch in the status blue,
 * to do left blank, failed a red stipple, and an overdue lot gets a red edge. Red means
 * those two things and nothing else (ADR-0088).
 */

const GAP = 10         // between parcels: room enough that each reads as its own
const CELL_GAP = 0     // lots share their boundary lines, as on a plat
const HEAD = 24        // a parcel's name strip
const SHEET = 14       // the neat line's margin

const HATCH = {
  done: 'done',
  in_progress: 'progress',
  failed: 'failed',
}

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
    { x: SHEET + 6, y: SHEET + 6, w: W - 2 * SHEET - 12, h: H - 2 * SHEET - 40 },
  )
  return blocks.map(({ item: { p }, x, y, w, h }, n) => {
    const box = { x: x + GAP / 2, y: y + GAP / 2, w: Math.max(0, w - GAP), h: Math.max(0, h - GAP) }
    const head = box.h > HEAD * 2 ? HEAD : 0
    const inner = { x: box.x, y: box.y + head, w: box.w, h: Math.max(0, box.h - head) }
    const cells = squarify((p.tasks || []).map(t => ({ t, value: 1 + (t.subtasks?.length || 0) })), inner)
      .map(({ item: { t }, x: cx, y: cy, w: cw, h: ch }) => ({
        t, x: cx + CELL_GAP / 2, y: cy + CELL_GAP / 2, w: Math.max(0, cw - CELL_GAP), h: Math.max(0, ch - CELL_GAP),
      }))
    return { p, n: n + 1, box, head, cells }
  })
}

export default function ShareTreemap({ projects, bp, onOpen }) {
  const { t } = useShareT()
  const uid = useId().replace(/:/g, '')
  const mobile = bp === 'mobile'
  const W = mobile ? 380 : 960, H = mobile ? 480 : 560
  const blocks = useMemo(() => treemapLayout(projects.filter(p => (p.tasks || []).length > 0), W, H), [projects, W, H])
  const [hover, setHover] = useState(null)
  const now = new Date()
  const statusName = st => t(`share.treemap.status.${st}`, { defaultValue: st })
  const pat = kind => `url(#${uid}-${kind})`

  return (
    <figure className={s.root} aria-label={t('share.treemap.label')}>
      <figcaption className={s.caption}>{t('share.treemap.caption')}</figcaption>
      <svg className={s.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('share.treemap.label')}>
        <Hatches uid={uid} />
        {/* The neat line, doubled as a printed sheet's is. */}
        <rect className={s.neat} x={SHEET - 4.5} y={SHEET - 4.5} width={W - 2 * SHEET + 9} height={H - 2 * SHEET + 9} />
        <rect className={s.neat} x={SHEET - 0.5} y={SHEET - 0.5} width={W - 2 * SHEET + 1} height={H - 2 * SHEET + 1} />
        {blocks.map(({ p, n, box, head, cells }) => {
          const done = (p.tasks || []).filter(x => x.status === 'done').length
          const active = hover === p.id
          return (
            <g key={p.id} className={s.project} data-active={active || undefined}
              onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}
              onClick={() => onOpen?.(p.id)} role="button" tabIndex={0} aria-label={t('share.treemap.open', { name: p.name })}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen?.(p.id) } }}>
              <rect className={s.block} x={box.x} y={box.y} width={box.w} height={box.h} />
              {head > 0 && (
                <text className={s.name} x={box.x + 7} y={box.y + 16}>
                  {fit(`${t('share.treemap.parcel', { n })} · ${p.name}`, box.w - 50, 11)}
                  <tspan className={s.count} dx={8}>{`${done}/${p.tasks.length}`}</tspan>
                </text>
              )}
              {cells.map(({ t: task, x, y, w, h }, i) => {
                const late = isOverdue(task, now)
                const hatch = HATCH[task.status]
                const lot = `${n}.${String(i + 1).padStart(2, '0')}`
                const label = w > 56 && h > 34 ? fit(task.title || '', w - 12, 11) : ''
                return (
                  <g key={task.id}>
                    <rect className={s.lot} x={x} y={y} width={w} height={h} />
                    {hatch && <rect x={x} y={y} width={w} height={h} fill={pat(hatch)} />}
                    {late && <rect className={s.late} x={x + 1.5} y={y + 1.5} width={Math.max(0, w - 3)} height={Math.max(0, h - 3)} />}
                    {w > 30 && h > 16 && <text className={s.lotNo} x={x + 5} y={y + 11}>{lot}</text>}
                    {label && <text className={s.task} x={x + 5} y={y + 27}>{label}</text>}
                    <title>{`${lot} · ${task.title} · ${statusName(task.status)}${late ? ` · ${t('share.treemap.overdue')}` : ''}${task.subtasks?.length ? ` · ${t('share.treemap.subtasks', { count: task.subtasks.length })}` : ''}`}</title>
                  </g>
                )
              })}
            </g>
          )
        })}
        <text className={s.sheetTitle} x={SHEET + 8} y={H - SHEET - 10}>{t('share.treemap.sheet')}</text>
      </svg>
      <div className={s.key}>
        {['done', 'in_progress', 'todo', 'failed'].map(st => (
          <span key={st}>
            <svg width="14" height="14" aria-hidden="true">
              <rect className={s.lot} x="0.5" y="0.5" width="13" height="13" />
              {HATCH[st] && <rect x="0.5" y="0.5" width="13" height="13" fill={pat(HATCH[st])} />}
            </svg>
            {statusName(st)}
          </span>
        ))}
        <span>
          <svg width="14" height="14" aria-hidden="true"><rect className={s.lot} x="0.5" y="0.5" width="13" height="13" /><rect className={s.late} x="2" y="2" width="10" height="10" /></svg>
          {t('share.treemap.overdue')}
        </span>
        <span className={s.hint}>{t('share.treemap.hint')}</span>
      </div>
    </figure>
  )
}

// The plat's land-use patterns, in user space so neighbouring lots' hatching lines up.
function Hatches({ uid }) {
  return (
    <defs>
      <pattern id={`${uid}-done`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--kt-ink)" strokeOpacity="0.44" strokeWidth="1" />
      </pattern>
      <pattern id={`${uid}-progress`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--kt-status-progress)" strokeOpacity="0.7" strokeWidth="1" />
        <line x1="0" y1="0" x2="6" y2="0" stroke="var(--kt-status-progress)" strokeOpacity="0.7" strokeWidth="1" />
      </pattern>
      <pattern id={`${uid}-failed`} width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="0.9" fill="var(--kt-status-failed)" fillOpacity="0.85" />
        <circle cx="4" cy="3.8" r="0.6" fill="var(--kt-status-failed)" fillOpacity="0.6" />
      </pattern>
    </defs>
  )
}
