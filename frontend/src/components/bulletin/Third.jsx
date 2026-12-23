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

/** The lower third: what state a thing is in, its name, and what happened to it. */
export default function Third({ id, tag, tone, where, title, line, action, two = false, leaving = false, ...rest }) {
  return (
    <section key={id} className={`${s.third} ${leaving ? s.leave : ''}`} {...rest}>
      <div className={`${s.strap} ${s.wipe}`}>
        <span className={`${s.tag} ${tone ? s[tone] : ''}`}>{tag}</span>
        {where && (where.to ? <Link className={s.where} to={where.to}>{where.name}</Link> : <span className={s.where}>{where.name}</span>)}
      </div>
      <div className={`${s.head} ${s.wipe}`} style={{ '--d': '.06s' }}>
        <h1 className={`${s.rise} ${title.length > 46 ? s.long : ''}`} style={{ '--d': '.18s' }}>{title}</h1>
      </div>
      <div className={`${s.more} ${two ? s.two : ''} ${s.wipe}`} style={{ '--d': '.12s' }}>
        <p>{line}</p>
        {action && <Link to={action.to}>{action.label}</Link>}
      </div>
    </section>
  )
}
