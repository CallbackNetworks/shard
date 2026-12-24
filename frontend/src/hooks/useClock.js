import { useEffect, useState } from 'react'

/** The time, kept fresh enough for a clock that shows minutes. */
export default function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20000)
    return () => clearInterval(id)
  }, [])
  return now
}
