import { useCountUp } from '../OverviewViews'
import { STATUS_COLOR } from '../../constants/theme'

// Where a summit may sit, in the backdrop's own 1440x720 space. Fixed slots rather than
// a layout pass: the picture has to be the same on every load, and the copy owns the
// left third, so every slot is to the right of it.
const SLOTS = [[960, 230], [760, 455], [1140, 545], [1250, 300], [930, 610], [1090, 395]]

function contour(cx, cy, r, seed, squash) {
  let d = ''
  for (let i = 0; i <= 96; i += 1) {
    const a = (i / 96) * Math.PI * 2
    const wobble = 1 + 0.13 * Math.sin(3 * a + seed) + 0.08 * Math.sin(5 * a + 2.3 * seed) + 0.045 * Math.sin(9 * a + 3.1 * seed)
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * r * wobble).toFixed(1)},${(cy + Math.sin(a) * r * wobble * squash).toFixed(1)}`
  }
  return `${d}Z`
}

// The page's picture: one summit per project, drawn as contour lines. A project with
// more work in it is a bigger hill, and each is labelled with the same done/total the
// card further down reports. Decorative for a screen reader — the figures it shows are
// all stated in text beside it.
function Terrain({ projects }) {
  const peaks = [...projects]
    .sort((a, b) => (b.tasks || []).length - (a.tasks || []).length)
    .slice(0, SLOTS.length)
    .map((p, i) => {
      const tasks = p.tasks || []
      const done = tasks.filter(t => t.status === 'done').length
      return {
        id: p.id, name: p.name, x: SLOTS[i][0], y: SLOTS[i][1], seed: 1.2 + i * 1.45,
        // The backdrop is anchored to its right edge, so a label that would run past it
        // is written leftwards instead.
        side: SLOTS[i][0] > 1050 ? -1 : 1,
        rings: Math.min(9, 3 + tasks.length), done, total: tasks.length,
        pct: tasks.length ? Math.round((done / tasks.length) * 100) : null,
      }
    })

  return (
    <svg className="kt-share-terrain" viewBox="0 0 1440 720" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      {Array.from({ length: 22 }, (_, k) => (
        <path key={`g${k}`} d={contour(960, 400, 104 + k * 44, (k + 1) * 0.37, 0.6)} style={{ opacity: 0.11 - k * 0.004 }} />
      ))}
      {peaks.map(p => (
        <g key={p.id}>
          {Array.from({ length: p.rings }, (_, k) => (
            <path key={k} d={contour(p.x, p.y, 31 + k * 21, p.seed + (k + 1) * 0.21, 0.6)} style={{ opacity: 0.62 - (k / p.rings) * 0.5 }} />
          ))}
          <rect className="kt-share-terrain-mark" x={p.x - 4} y={p.y - 4} width="7" height="7" />
          <line className="kt-share-terrain-mark" x1={p.x + p.side * 4} y1={p.y} x2={p.x + p.side * 42} y2={p.y} />
          <text x={p.x + p.side * 50} y={p.y + 4} textAnchor={p.side > 0 ? 'start' : 'end'}>
            {p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name}
          </text>
          <text className="kt-share-terrain-sub" x={p.x + p.side * 50} y={p.y + 21} textAnchor={p.side > 0 ? 'start' : 'end'}>
            {p.pct == null ? 'no tasks yet' : `${p.done}/${p.total} · ${p.pct}%`}
          </text>
        </g>
      ))}
    </svg>
  )
}

const pad = n => String(n).padStart(2, '0')

// The top of the page is one picture: the terrain on the right, and on the left the
// name, one sentence saying where things stand, and the completion figure. The
// smaller figures are a single strip of readouts along the bottom edge.
export default function ShareHero({ identity, summary, projects = [], now }) {
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const dateStr = now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
  const pct = Math.round(summary.overall_progress)
  const shown = useCountUp(pct)
  const readouts = [
    ['Projects', summary.total_projects],
    ['Tasks', summary.total_tasks],
    ['Done', summary.done_tasks, STATUS_COLOR.done],
    ['Overdue', summary.overdue_tasks, summary.overdue_tasks > 0 ? STATUS_COLOR.failed : undefined],
    ...(summary.total_decisions > 0 ? [['Decisions', summary.total_decisions]] : []),
  ]

  return (
    <header className="kt-share-hero">
      <Terrain projects={projects} />
      <div className="kt-share-hero-fade" aria-hidden="true" />

      <div className="kt-share-hero-in">
        <div className="kt-share-kicker">
          <span>Shared status · read-only</span>
          <span className="kt-share-time">{dateStr} {timeStr}</span>
        </div>

        <h1 className="kt-share-title">
          {identity?.name || 'Loading...'}
        </h1>
        <p className="kt-share-lede">
          <b>{summary.done_tasks} of {summary.total_tasks} tasks done</b>
          {' '}across {summary.total_projects} {summary.total_projects === 1 ? 'project' : 'projects'}.{' '}
          {summary.overdue_tasks > 0 ? `${summary.overdue_tasks} overdue.` : 'Nothing is overdue.'}
        </p>
        {identity?.description && (
          <p className="kt-share-description">{identity.description}</p>
        )}

        <div className="kt-share-score" role="img" aria-label={`Overall progress ${pct}%`}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.9" />
            <circle className="is-value" cx="18" cy="18" r="15.9" strokeDasharray={`${shown} 100`} transform="rotate(-90 18 18)" />
          </svg>
          <span className="kt-share-score-num" aria-hidden="true">{shown}<i>%</i></span>
        </div>

        <dl className="kt-share-readouts">
          {readouts.map(([label, value, tone]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd style={tone ? { color: tone } : undefined}>{pad(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  )
}
