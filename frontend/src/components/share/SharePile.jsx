import { useState } from 'react'
import Pile from '../analytics/Pile'
import { pileWords, weekSaid } from '../analytics/words'
import useWidth from '../../hooks/useWidth'
import { useShareT } from './shareLang'
import { whole } from './utils'
import s from './ShareAnalytics.module.css'

/**
 * Is it getting done (ADR-0197): the owner's own picture of it, for the work on this link,
 * under the one line that says what came in and what left. A week read off the picture is
 * said on that line, which keeps room for the longest of them, so nothing moves under a finger.
 */
export default function SharePile({ pile, narrow }) {
  const { t, lang } = useShareT()
  const [at, setAt] = useState(null)
  const [box, width] = useWidth()
  const height = narrow ? 270 : 300
  const rest = whole(pileWords(pile, { t, lang }).line)
  const weeks = pile.weeks.map(week => whole(weekSaid(week, t, lang)))
  const longest = weeks.reduce((a, b) => (b.length > a.length ? b : a), '')
  return (
    <>
      <p className={s.said} data-reading={at != null || undefined} data-rest={rest} data-read={longest}><span>{at == null ? rest : weeks[at]}</span></p>
      <div ref={box} className={s.pile} style={{ height }}>
        {width > 0 && <Pile pile={pile} width={width} height={height} narrow={narrow} at={at} onAt={setAt} />}
      </div>
    </>
  )
}
