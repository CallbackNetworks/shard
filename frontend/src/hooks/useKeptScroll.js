import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

// Where each history entry was scrolled to, for as long as the app is open.
const kept = new Map()

/**
 * Puts a list back where it was when somebody returns to it with Back (ADR-0183).
 *
 * Working down a list is open, back, next, and starting again from the top each time is
 * the list being unusable. A browser does this for a page that scrolls the document; here
 * the list scrolls itself on a desk and the app's main column on a phone, so both are
 * kept. Returns the ref for the list.
 */
export default function useKeptScroll() {
  const list = useRef(null)
  const { key } = useLocation(), how = useNavigationType()
  useLayoutEffect(() => {
    const scrollers = [list.current, document.getElementById('main-content')].filter(Boolean)
    if (how === 'POP') kept.get(key)?.forEach((top, i) => { if (scrollers[i]) scrollers[i].scrollTop = top })
    const save = () => kept.set(key, scrollers.map(el => el.scrollTop))
    scrollers.forEach(el => el.addEventListener('scroll', save, { passive: true }))
    return () => scrollers.forEach(el => el.removeEventListener('scroll', save))
  }, [key, how])
  return list
}
