import { useLayoutEffect, useRef, useState } from 'react'

/** How wide an element stands on the page, kept as it changes: 0 until that is known. */
export default function useWidth() {
  const box = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    const read = () => setWidth(Math.round(el.clientWidth))
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return [box, width]
}
