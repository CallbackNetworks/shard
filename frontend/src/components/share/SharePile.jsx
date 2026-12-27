import { useState } from 'react'
import Pile from '../analytics/Pile'
import { pileWords } from '../analytics/words'
import useWidth from '../../hooks/useWidth'
import { useShareT } from './shareLang'
import s from './ShareAnalytics.module.css'

/** The same four weeks the server's sum is over (`work_history.RECENT`). */
const RECENT = 28 * 86400000

/**
 * Is it getting done (ADR-0197): the owner's own picture of it, for the work on this link,
 * under the one line that says what came in and what left.
 */
export default function SharePile({ pile, narrow }) {
  const { t, lang } = useShareT()
  const [at, setAt] = useState(null)
  const [box, width] = useWidth()
  const height = narrow ? 270 : 300
  return (
    <>
      <p className={s.said}>{pileWords(pile, { t, lang, since: Date.parse(pile.now) - RECENT }).line}</p>
      <div ref={box} className={s.pile} style={{ height }}>
        {width > 0 && <Pile pile={pile} now={pile.now} width={width} height={height} narrow={narrow} at={at} onAt={setAt} />}
      </div>
    </>
  )
}
