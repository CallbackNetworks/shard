import { useEffect, useRef, useState } from 'react'

/** A wait shorter than this is not worth a word: it would only flash. */
const SHORT = 300

/**
 * What a press has to fetch first. `run(ask, then)` hands `then` what `ask` brought, unless it
 * was let go of meanwhile (`drop`, or the button is gone). `state` is what to say of it:
 * null, 'loading' or 'failed'.
 */
export default function useLoad() {
  const [state, setState] = useState(null)
  const turn = useRef(null)
  useEffect(() => () => { turn.current = null }, [])
  const drop = () => {
    turn.current = null
    setState(null)
  }
  const run = async (ask, then) => {
    if (turn.current) return
    const mine = turn.current = {}
    const still = () => turn.current === mine
    if (state === 'failed') setState('loading')
    const slow = setTimeout(() => still() && setState('loading'), SHORT)
    try {
      const got = await ask()
      if (!still()) return
      drop()
      then(got)
    } catch {
      if (!still()) return
      turn.current = null
      setState('failed')
    } finally {
      clearTimeout(slow)
    }
  }
  return { state, run, drop }
}
