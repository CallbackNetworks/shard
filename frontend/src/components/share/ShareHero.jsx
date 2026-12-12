import { useCountUp } from '../OverviewViews'

// The top of the page is one picture: the map on the right (handed in by the page, so
// there is one terrain on it and not a decorative second), and on the left the name,
// one sentence saying where things stand, and the completion figure. The smaller
// figures are a single strip of readouts along the bottom edge.
export default function ShareHero({ identity, summary, now, picture = null, footer = null, plain = false, doors = null }) {
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const dateStr = now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
  const pct = Math.round(summary.overall_progress)
  const title = identity?.name || 'Loading...'
  const shown = useCountUp(pct)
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
            {/* Kinetic: each word lands on its own beat, and a cursor holds the end of
                the line the way the app's own page titles do. The words are spans for
                the motion only — the heading is read as the one name it is. */}
            <h1 className="kt-share-title" aria-label={title}>
              {title.split(/\s+/).map((word, i) => (
                <span key={`${word}${i}`} aria-hidden="true" style={{ animationDelay: `${0.12 + i * 0.09}s` }}>{word}</span>
              ))}
              <i className="kt-share-title-cursor" aria-hidden="true" />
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
