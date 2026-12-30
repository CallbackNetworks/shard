import { useCallback, useEffect, useRef } from 'react'

/**
 * A curve read off like a slider: the arrows go one step, Home and End to its ends, Escape
 * lets go, and a pointer or a finger reads wherever it is. `at` is the step being read, or
 * null at rest, which is one past the last step. Where the steps stand in columns of `rows`,
 * left and right go a column and up and down a step, as they are drawn. Where something
 * beside the curve goes on from a reading, `around` holds the two: a step that was pressed or
 * reached with the keyboard stays read (`onKept`) while the mouse or Tab goes over to it.
 */
export default function useSlide({ at, steps, rows = 1, onAt, name, words, find, around, onKept }) {
  const now = at ?? steps
  const go = useCallback(next => { if (next !== at) onAt(next) }, [at, onAt])
  const read = e => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width) go(find((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height))
  }
  // A reading lets go on a press anywhere else and on Escape wherever the keyboard is: a
  // finger or a mouse that read the curve never gave it the keyboard to lose.
  const box = useRef(null), drop = useRef(onAt), held = at != null
  drop.current = onAt
  const kept = useRef(false)
  const keep = yes => {
    if (!around || kept.current === yes) return
    kept.current = yes
    onKept(yes)
  }
  useEffect(() => { if (!held) keep(false) })
  useEffect(() => {
    if (!held) return undefined
    // By the way the press came: a number it landed on may be gone from the picture by now.
    const press = e => { if (!e.composedPath().includes((around || box).current)) drop.current(null) }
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
  }, [held, around])
  return {
    ref: box, role: 'slider', tabIndex: 0,
    'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': steps, 'aria-valuenow': now, 'aria-valuetext': words,
    onKeyDown: e => {
      const down = rows > 1 ? 1 : -1
      const by = { ArrowLeft: -rows, ArrowRight: rows, ArrowDown: down, ArrowUp: -down, Home: -now, End: steps }[e.key]
      if (by == null) return
      e.preventDefault()
      keep(true)
      // From rest the first step back is the last one there is, however long a step is.
      const next = at == null && by < 0 && e.key !== 'Home' ? steps - 1 : now + by
      if (next >= 0) go(next >= steps ? null : next)
    },
    onBlur: e => { if (!around?.current?.contains(e.relatedTarget)) go(null) },
    onPointerDown: e => {
      keep(true)
      read(e)
    },
    onPointerMove: e => { if (!kept.current || e.buttons || e.pointerType === 'touch') read(e) },
    // A finger that lifts leaves its reading on screen; it goes when something else is pressed.
    onPointerLeave: e => { if (e.pointerType !== 'touch' && !kept.current) go(null) },
    // Unless it was a finger on its way to scroll the page, which read this by accident.
    onPointerCancel: () => go(null),
  }
}
