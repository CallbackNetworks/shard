import { useEffect, useState } from 'react'

// Whether motion drawn by script should hold still, by the same rule the stylesheet
// applies to animations: `data-motion="reduced"` stops it, `"full"` keeps it whatever
// the system says, and with neither the system's reduced-motion setting decides.
// Read live, so a setting changed while the page is open takes effect at once.
export function stillNow() {
  if (typeof document === 'undefined') return false
  const set = document.documentElement.getAttribute('data-motion')
  if (set === 'reduced') return true
  if (set === 'full') return false
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export default function useStillMotion() {
  const [still, setStill] = useState(stillNow)
  useEffect(() => {
    const update = () => setStill(stillNow())
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    mq?.addEventListener?.('change', update)
    const mo = typeof MutationObserver === 'function' ? new MutationObserver(update) : null
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] })
    return () => { mq?.removeEventListener?.('change', update); mo?.disconnect() }
  }, [])
  return still
}
