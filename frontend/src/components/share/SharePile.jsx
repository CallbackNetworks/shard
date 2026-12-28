import { useState } from 'react'
import Pile from '../analytics/Pile'
import { pileWords, weekSaid } from '../analytics/words'
import useWidth from '../../hooks/useWidth'
import { useShareT } from './shareLang'
import s from './ShareAnalytics.module.css'

/** The same four weeks the server's sum is over (`work_history.RECENT`). */
const RECENT = 28 * 86400000

/** A line that breaks between two counts, never between a count and what was counted. */
const whole = said => said.replace(/\d+(?: \p{L}+)+/gu, count => count.replaceAll(' ', '\u00a0')).replace(/(\p{Script=Han}) (?=\d)/gu, '$1\u00a0')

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
  const rest = whole(pileWords(pile, { t, lang, since: Date.parse(pile.now) - RECENT }).line)
  const weeks = pile.weeks.map(week => whole(weekSaid(week, t, lang)))
  const longest = weeks.reduce((a, b) => (b.length > a.length ? b : a), '')
  return (
    <>
      <p className={s.said} data-rest={rest} data-read={longest}><span>{at == null ? rest : weeks[at]}</span></p>
      <div ref={box} className={s.pile} style={{ height }}>
        {width > 0 && <Pile pile={pile} now={pile.now} width={width} height={height} narrow={narrow} at={at} onAt={setAt} />}
      </div>
    </>
  )
}
