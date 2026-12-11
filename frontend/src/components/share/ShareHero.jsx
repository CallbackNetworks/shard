import { useCountUp } from '../OverviewViews'
import { STATUS_COLOR } from '../../constants/theme'

const pad = n => String(n).padStart(2, '0')

// The top of the page is one picture: the map on the right (handed in by the page, so
// there is one terrain on it and not a decorative second), and on the left the name,
// one sentence saying where things stand, and the completion figure. The smaller
// figures are a single strip of readouts along the bottom edge.
export default function ShareHero({ identity, summary, now, picture = null, footer = null }) {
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
          </div>
          {picture && <div className="kt-share-hero-picture">{picture}</div>}
        </div>

        <div className="kt-share-hero-foot">
        <dl className="kt-share-readouts">
          {readouts.map(([label, value, tone]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd style={tone ? { color: tone } : undefined}>{pad(value)}</dd>
            </div>
          ))}
        </dl>
        {footer}
        </div>
      </div>
    </header>
  )
}
