import { useEffect, useRef, useState } from 'react'
import { stillNow } from '../../hooks/useStillMotion'
import useWidth from '../../hooks/useWidth'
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

export const scrollToSection = key => document.getElementById(`share-section-${key}`)?.scrollIntoView({ behavior: stillNow() ? 'auto' : 'smooth', block: 'start' })

/** The least room Ask takes at the end of the bar, the space before it included. */
const ASK = 44

/** The one section being read, as a button that opens the names of them all. */
function SectionMenu({ sections, active }) {
  const { t } = useShareT()
  const [open, setOpen] = useState(false)
  const root = useRef(null), button = useRef(null), list = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    // The bar may stand at the foot of the first screen, with no room under it.
    list.current.scrollIntoView?.({ block: 'nearest' })
    const away = e => { if (!root.current.contains(e.target)) setOpen(false) }
    const key = e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setOpen(false)
      button.current.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const pick = key => {
    setOpen(false)
    button.current.focus({ preventScroll: true })
    scrollToSection(key)
  }
  const current = sections.find(s => s.key === active) || sections[0]
  return (
    <div ref={root} className="kt-share-menu">
      <button ref={button} type="button" className="is-active" aria-expanded={open} onClick={() => setOpen(!open)}>
        {sectionLabel(current, t)}
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      {open && (
        <ul ref={list}>
          {sections.map(s => (
            <li key={s.key}>
              <button type="button" className={s === current ? 'is-active' : ''} aria-current={s === current || undefined} onClick={() => pick(s.key)}>{sectionLabel(s, t)}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * The page's sections on one line, with Ask at the end of it. Where their names do not all
 * fit, the line is the one being read and opens the rest: a name is never cut (ADR-0199).
 */
export default function ShareScrollNav({ activeSection, activeAction, sections = SECTIONS, onAction }) {
  const { t } = useShareT()
  const [bar, width] = useWidth()
  // The names stay in the page to be measured, so they come back when there is room.
  const [names, needed] = useWidth()
  const fits = needed + ASK <= width || !width
  const places = sections.filter(s => !s.action), actions = sections.filter(s => s.action)
  return (
    <div ref={bar} className="kt-share-nav">
      <div className={fits ? undefined : 'kt-share-measured'}>
        <div ref={names} className="kt-share-names">
          {places.map(s => <button key={s.key} type="button" className={activeSection === s.key ? 'is-active' : ''} onClick={() => scrollToSection(s.key)}>{sectionLabel(s, t)}</button>)}
        </div>
      </div>
      {!fits && <SectionMenu sections={places} active={activeSection} />}
      {actions.map(s => <button key={s.key} type="button" className={activeAction === s.key ? 'is-action is-active' : 'is-action'} onClick={() => onAction?.(s.key)}>{sectionLabel(s, t)}</button>)}
    </div>
  )
}

export { SECTIONS }
