import { useCountUp } from '../OverviewViews'
import { STATUS_COLOR } from '../../constants/theme'

// The top of the page is one picture: the map on the right (handed in by the page, so
// there is one terrain on it and not a decorative second), and on the left the name,
// one sentence saying where things stand, and the completion figure. The smaller
// figures are a single strip of readouts along the bottom edge.
export default function ShareHero({ identity, summary, now, picture = null, footer = null, plain = false, doors = null }) {
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const dateStr = now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
  const pct = Math.round(summary.overall_progress)
  const shown = useCountUp(pct)
  const { total_tasks: total, done_tasks: done, overdue_tasks: late } = summary
  const togo = Math.max(0, total - done)
  // One mark per task while they can be counted by eye; past that, the same three
  // parts as one bar.
  const marks = total <= 48
    ? Array.from({ length: total }, (_, i) => (i < done ? 'done' : i < done + late ? 'late' : 'open'))
    : null
  const ways = [
    ['projects', summary.total_projects, summary.total_projects === 1 ? 'project' : 'projects'],
    ...(summary.total_decisions > 0 ? [['decisions', summary.total_decisions, summary.total_decisions === 1 ? 'decision' : 'decisions']] : []),
  ]

  return (
    <header className="kt-share-hero">
      <div className="kt-share-hero-in">
        <div className="kt-share-kicker">
          <span>Shared status · read-only</span>
          <span className="kt-share-time">{dateStr} {timeStr}</span>
        </div>

        <div className={picture ? 'kt-share-hero-grid' : 'kt-share-hero-grid is-alone'}>
          <div className="kt-share-hero-copy">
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

            {/* The work, counted where it can be seen: a mark per task, filled when done. */}
            <div className="kt-share-tally">
              <div
                className={marks ? 'kt-share-marks' : 'kt-share-marks is-bar'}
                role="img"
                aria-label={`${done} of ${total} tasks done, ${late} overdue`}
              >
                {marks
                  ? marks.map((kind, i) => <i key={i} className={`is-${kind}`} />)
                  : [['done', done], ['late', late], ['open', togo - late]].map(([kind, n]) => n > 0 && (
                    <i key={kind} className={`is-${kind}`} style={{ flexGrow: n }} />
                  ))}
              </div>
              <p>
                <b style={{ color: STATUS_COLOR.done }}>{done}</b> done
                <b>{togo}</b> to go
                <b style={late > 0 ? { color: STATUS_COLOR.failed } : undefined}>{late}</b> overdue
              </p>
            </div>

            {/* The ways further in. A count with a section behind it is the way into that
                section, so no figure is printed twice. */}
            <nav className="kt-share-ways" aria-label="Sections">
              {ways.map(([key, n, noun]) => (doors?.[key] ? (
                <button key={key} type="button" aria-pressed={doors.pressed === key} onClick={doors[key]}>
                  <b>{n}</b> {noun}<i aria-hidden="true">→</i>
                </button>
              ) : (
                <span key={key}><b>{n}</b> {noun}</span>
              )))}
              {footer}
            </nav>
          </div>
          {/* `plain`: what sits here is text, so it keeps to the column instead of
              bleeding out under the copy and fading the way the terrain does. */}
          {picture && <div className={plain ? 'kt-share-hero-picture is-plain' : 'kt-share-hero-picture'}>{picture}</div>}
        </div>

      </div>
    </header>
  )
}
