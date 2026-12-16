import { useCountUp } from '../OverviewViews'
import { ShareLangSwitch, useShareT } from './shareLang'

// The top of the page is one picture: the map on the right (handed in by the page, so
// there is one terrain on it and not a decorative second), and on the left the name,
// one sentence saying where things stand, and the completion figure. The smaller
// figures are a single strip of readouts along the bottom edge.
export default function ShareHero({ identity, summary, now, picture = null, footer = null, plain = false, doors = null }) {
  const { t, lang } = useShareT()
  const timeStr = now.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })
  const dateStr = now.toLocaleDateString(lang, { month: 'short', day: 'numeric', year: 'numeric' })
  // From the counts, rounded once — the server's figure is already rounded to a decimal.
  const pct = summary.total_tasks ? Math.round((summary.done_tasks / summary.total_tasks) * 100) : Math.round(summary.overall_progress || 0)
  const title = identity?.name || t('share.loading')
  const shown = useCountUp(pct)
  const ways = [
    ['projects', summary.total_projects, t('share.hero.projectsNoun', { count: summary.total_projects })],
    ...(summary.total_decisions > 0 ? [['decisions', summary.total_decisions, t('share.hero.decisionsNoun', { count: summary.total_decisions })]] : []),
  ]

  return (
    <header className="kt-share-hero">
      <div className="kt-share-hero-in">
        <div className="kt-share-kicker">
          <span>{t('share.hero.kicker')}</span>
          <span className="kt-share-kicker-end">
            <span className="kt-share-time">{dateStr} {timeStr}</span>
            <ShareLangSwitch />
          </span>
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
              <b>{t('share.hero.done', { done: summary.done_tasks, count: summary.total_tasks })}</b>
              {t('share.hero.across', { count: summary.total_projects })}
              {/* Sentences in English are spaced apart; in Chinese they are not. */}
              {lang === 'en' ? ' ' : ''}
              {summary.overdue_tasks > 0 ? t('share.hero.overdue', { count: summary.overdue_tasks }) : t('share.hero.nothingOverdue')}
              {/* Failed is its own word (ADR-0089): not late, and not to be found only inside a card. */}
              {summary.failed_tasks > 0 && <>{lang === 'en' ? ' ' : ''}<b className="kt-share-lede-failed">{t('share.hero.failed', { count: summary.failed_tasks })}</b></>}
            </p>
            {identity?.description && (
              <p className="kt-share-description">{identity.description}</p>
            )}

            {/* The figure alone: a ring beside it drew the same number a third time,
                after the sentence above and the digits themselves. */}
            <div className="kt-share-score" role="img" aria-label={t('share.hero.progressLabel', { pct })}>
              <span className="kt-share-score-num" aria-hidden="true">{shown}<i>%</i></span>
            </div>

            {/* The ways further in. A count with a section behind it is the way into that
                section, so no figure is printed twice. */}
            <nav className="kt-share-ways" aria-label={t('share.hero.sections')}>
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
