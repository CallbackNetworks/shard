import { useCallback, useEffect, useRef } from 'react'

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
  // A reading lets go on a press anywhere else and on Escape wherever the keyboard is: a
  // finger or a mouse that read the curve never gave it the keyboard to lose.
  const box = useRef(null), drop = useRef(onAt), held = at != null
  drop.current = onAt
  useEffect(() => {
    if (!held) return undefined
    // By the way the press came: a number it landed on may be gone from the picture by now.
    const press = e => { if (!e.composedPath().includes(box.current)) drop.current(null) }
    const key = e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      drop.current(null)
    }
    document.addEventListener('pointerdown', press)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', press)
      document.removeEventListener('keydown', key)
    }
  }, [held])
  return {
    ref: box, role: 'slider', tabIndex: 0,
    'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': steps, 'aria-valuenow': now, 'aria-valuetext': words,
    onKeyDown: e => {
      const next = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: steps }[e.key]
      if (next == null) return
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
