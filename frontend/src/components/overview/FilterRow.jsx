import { useEffect, useRef, useState } from 'react'
import s from './Overview.module.css'

/**
 * A row of choices. On a phone it scrolls sideways instead of wrapping, fades on
 * whichever side has more, and brings the chosen one into view (ADR-0183).
 */
export default function FilterRow({ label, chosen, children }) {
  const row = useRef(null)
  const [edge, setEdge] = useState({ in: false, end: true })
  useEffect(() => {
    const el = row.current
    if (!el) return undefined
    const read = () => setEdge(was => {
      const next = { in: el.scrollLeft > 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 }
      return next.in === was.in && next.end === was.end ? was : next
    })
    const on = el.querySelector('[aria-pressed="true"]')
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2)
    read()
    el.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)
    return () => { el.removeEventListener('scroll', read); window.removeEventListener('resize', read) }
  }, [chosen])
  return (
    <div ref={row} role="group" aria-label={label} className={`${s.choices} ${edge.in ? s.in : ''} ${edge.end ? s.end : ''}`}>{children}</div>
  )
}
