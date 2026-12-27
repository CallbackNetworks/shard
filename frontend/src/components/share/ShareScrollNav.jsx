import { useState, useEffect, useRef } from 'react'
import { useShareT } from './shareLang'

// `action` entries have no section on the page to scroll to — they raise something
// instead. ASK became one when the assistant moved out of the scroll flow and into a
// dock (ADR-0157): taking a thing out of the page must not take it out of the page's
// own table of contents, which is the only place a visitor learns it exists.
const SECTIONS = [
  { key: 'overview', label: 'OVERVIEW' },
  { key: 'decisions', label: 'DECISIONS' },
  { key: 'graph', label: 'MAP' },
  { key: 'analytics', label: 'ANALYTICS' },
  { key: 'activity', label: 'ACTIVITY' },
  { key: 'ask', label: 'ASK', action: true },
]

// The label a visitor reads, in the page's language. `label` stays on each entry for
// anything that reads SECTIONS directly; a key this list does not know keeps it.
function sectionLabel(section, t) {
  switch (section.key) {
    case 'overview': return t('share.nav.overview')
    case 'graph': return t('share.nav.map')
    case 'analytics': return t('share.nav.analytics')
    case 'decisions': return t('share.nav.decisions')
    case 'activity': return t('share.nav.activity')
    case 'ask': return t('share.nav.ask')
    default: return section.label
  }
}

export default function ShareScrollNav({ activeSection, activeAction, color, sections = SECTIONS, onAction }) {
  const { t } = useShareT()
  const [stuck, setStuck] = useState(false)
  const sentinelRef = useRef(null)

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting),
      { threshold: 0 }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [])

  // Whether the names fit on one line: when they do not, Ask keeps the end of the bar
  // and the names run out under it.
  const bar = useRef(null)
  const [over, setOver] = useState(false)
  useEffect(() => {
    const el = bar.current
    if (!el) return undefined
    const read = () => setOver(el.scrollWidth > el.clientWidth + 1)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [sections.length, t])

  const scrollTo = (key) => {
    const el = document.getElementById(`share-section-${key}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      <div ref={sentinelRef} className="kt-share-nav-sentinel" />
      <div ref={bar} className={`kt-share-nav${stuck ? ' is-stuck' : ''}${over ? ' is-over' : ''}`} style={{ '--share-accent': color }}>
        {sections.map(s => {
          const active = s.action ? activeAction === s.key : activeSection === s.key
          return (
            <button
              key={s.key}
              className={[active ? 'is-active' : '', s.action ? 'is-action' : ''].filter(Boolean).join(' ')}
              onClick={() => (s.action ? onAction?.(s.key) : scrollTo(s.key))}
            >
              {sectionLabel(s, t)}
            </button>
          )
        })}
      </div>
    </>
  )
}

export { SECTIONS }
