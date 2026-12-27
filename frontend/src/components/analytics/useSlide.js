import { useCallback } from 'react'

/**
 * A curve read off like a slider: the arrows go one step, Home and End to its ends, Escape
 * lets go, and a pointer or a finger reads wherever it is. `at` is the step being read, or
 * null at rest, which is one past the last step.
 */
export default function useSlide({ at, steps, onAt, name, words, find }) {
  const now = at ?? steps
  const go = useCallback(next => { if (next !== at) onAt(next) }, [at, onAt])
  const read = e => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width) go(find((e.clientX - box.left) / box.width))
  }
  return {
    role: 'slider', tabIndex: 0,
    'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': steps, 'aria-valuenow': now, 'aria-valuetext': words,
    onKeyDown: e => {
      const next = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: steps, Escape: steps }[e.key]
      // With nothing held, Escape belongs to whatever this stands in.
      if (next == null || (e.key === 'Escape' && at == null)) return
      e.preventDefault()
      go(next >= steps ? null : Math.max(0, next))
    },
    onBlur: () => go(null),
    onPointerDown: read,
    onPointerMove: read,
    // A finger that lifts leaves its reading on screen; it goes when something else is pressed.
    onPointerLeave: e => { if (e.pointerType !== 'touch') go(null) },
    // Unless it was a finger on its way to scroll the page, which read this by accident.
    onPointerCancel: () => go(null),
  }
}
