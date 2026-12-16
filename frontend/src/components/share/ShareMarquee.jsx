import { useEffect, useState } from 'react'
import useTickerLoop from '../../hooks/useTickerLoop'
import { plainDetail, relativeTime } from './utils'
import { useShareT } from './shareLang'

const PX_PER_SECOND = 48

// What a person did. The log also holds what the system did (rules firing, SLA
// escalations, tokens rotated, page views), which is true and is not news.
const HUMAN = new Set([
  'task.created', 'task.done', 'task.failed', 'task.status_changed', 'task.progress_updated',
  'task.assigned', 'task.imported', 'project.created', 'project.archived', 'comment.created',
  'goal.created', 'node.created', 'dependency.created', 'share.note',
])
const isHuman = a => HUMAN.has(a.action) || a.action.startsWith('decision.')
const MAX_ITEMS = 10
const PAUSE_KEY = 'kt-share-motion'

const readPaused = () => {
  try { return localStorage.getItem(PAUSE_KEY) === 'reduced' } catch { return false }
}

// The visitor's say over the page's motion. The app's own preference sets
// `data-motion="full"` on load, which would overrule a visitor's system setting on a
// page they do not own a preference on; here it is the visitor's pause, or nothing, so
// the system's reduced-motion setting decides. Restored on the way out.
function useVisitorMotion() {
  const [paused, setPaused] = useState(readPaused)
  useEffect(() => {
    const root = document.documentElement
    const before = root.getAttribute('data-motion')
    if (paused) root.setAttribute('data-motion', 'reduced')
    else root.removeAttribute('data-motion')
    return () => { if (before == null) root.removeAttribute('data-motion'); else root.setAttribute('data-motion', before) }
  }, [paused])
  const toggle = () => setPaused(p => {
    try { localStorage.setItem(PAUSE_KEY, p ? 'full' : 'reduced') } catch { /* a private window keeps it for the visit */ }
    return !p
  })
  return [paused, toggle]
}

// The newest things people did, scrolling across the top of the page. With nothing to
// report it is not drawn: a bar repeating "shared status" said what the line under it
// already says, and moving text that carries nothing still pulls the eye.
export default function ShareMarquee({ activity = [] }) {
  const { t } = useShareT()
  const [paused, togglePause] = useVisitorMotion()
  // One line per task, its newest: a task's created, 55%, 100% and done in a row was one
  // piece of news told four times.
  const seen = new Set()
  const items = activity
    .filter(isHuman)
    .filter(a => {
      if (!a.task_id) return true
      if (seen.has(a.task_id)) return false
      seen.add(a.task_id)
      return true
    })
    .slice(0, MAX_ITEMS)
    .map(a => ({ when: relativeTime(a.created_at, t), text: plainDetail(a.detail) || a.action.replaceAll('.', ' ') }))
  // The hook keys its measurement on string content, so each item is flattened once.
  const labels = items.map(i => `${i.when || ''}\u0000${i.text}`)
  const loop = useTickerLoop(labels, PX_PER_SECOND)
  if (items.length === 0) return null

  return (
    <section className="kt-share-marquee" aria-label={t('share.marquee.label')}>
      {/* Moving text has to be stoppable (WCAG 2.2.2); this also stills the map. */}
      <button type="button" className="kt-share-marquee-pause" aria-pressed={paused} onClick={togglePause}>
        {paused ? t('share.marquee.play') : t('share.marquee.pause')}
      </button>
      <div className="kt-share-marquee-track" ref={loop.trackRef} style={loop.style}>
        {loop.loopItems.map((label, i) => {
          const [when, text] = label.split('\u0000')
          return (
            <span key={i} aria-hidden={i >= labels.length || undefined}>
              {when && <b>{when}</b>}
              {text}
            </span>
          )
        })}
      </div>
    </section>
  )
}
