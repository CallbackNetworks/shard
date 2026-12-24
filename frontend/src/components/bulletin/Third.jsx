import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { stillNow } from '../../hooks/useStillMotion'
import s from './Bulletin.module.css'

const LEAVE = 180

/**
 * One cue for everything on a headline: the words leave, and only then does the picture
 * cut and the next words arrive. Returns what to show now and whether it is leaving.
 */
export function useCue(key, value) {
  const [on, setOn] = useState({ key, value })
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (key === on.key || on.key == null || stillNow()) {
      setOn(prev => (prev.key === key && prev.value === value ? prev : { key, value }))
      setLeaving(false)
      return undefined
    }
    setLeaving(true)
    const id = setTimeout(() => { setOn({ key, value }); setLeaving(false) }, LEAVE)
    return () => clearTimeout(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `on` is what this effect sets
  }, [key, value])
  return [on.value, leaving]
}

/**
 * The lower third: what state a thing is in, its name, and what happened to it.
 * `short` is for a headline that is one line by nature: it does not hold room for two.
 * `live` is for a headline that changes in place: it is read out when it does.
 */
export default function Third({ id, tag, tone, where, title, line, action, two = false, short = false, live = false, leaving = false, ...rest }) {
  return (
    <section key={id} className={`${s.third} ${leaving ? s.leave : ''}`} {...rest}>
      <div className={`${s.strap} ${s.wipe}`}>
        <span className={`${s.tag} ${tone ? s[tone] : ''}`}>{tag}</span>
        {where && (where.to ? <Link className={s.where} to={where.to}>{where.name}</Link> : <span className={s.where}>{where.name}</span>)}
      </div>
      <div className={`${s.head} ${s.wipe}`} style={{ '--d': '.06s' }}>
        <h1 className={`${s.rise} ${typeof title === 'string' && title.length > 46 ? s.long : ''} ${short ? s.short : ''}`} style={{ '--d': '.18s' }} {...(live ? { tabIndex: -1, 'aria-live': 'polite' } : {})}>{title}</h1>
      </div>
      <div className={`${s.more} ${two ? s.two : ''} ${s.wipe}`} style={{ '--d': '.12s' }}>
        <p>{line}</p>
        {action && (action.to ? <Link to={action.to}>{action.label}</Link> : <button type="button" onClick={action.onPress}>{action.label}</button>)}
      </div>
    </section>
  )
}
