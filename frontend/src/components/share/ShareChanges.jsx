import { useEffect, useRef, useState } from 'react'
import { changeDays, cutTo, firstDays } from '../../utils/shareChanges'
import { useShareT } from './shareLang'
import s from './ShareChanges.module.css'

const DAY = 86400000

function kindWord(kind, t) {
  switch (kind) {
    case 'done': return t('share.changes.done')
    case 'failed': return t('share.changes.failed')
    case 'in_progress': return t('share.changes.started')
    case 'todo': return t('share.changes.reopened')
    case 'created': return t('share.changes.created')
    case 'decided': return t('share.changes.decided')
    default: return t('share.changes.commented')
  }
}

function dayWord(day, t, lang) {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const ago = Math.round((today - day) / DAY)
  if (ago === 0) return t('share.changes.today')
  if (ago === 1) return t('share.changes.yesterday')
  const at = new Date(day)
  return at.toLocaleDateString(lang, { month: 'short', day: 'numeric', ...(at.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })
}

function Group({ kind, items, names }) {
  const { t } = useShareT()
  const [all, setAll] = useState(false)
  const few = cutTo(items), shown = all ? items : few
  return (
    <div className={s.group} data-kind={kind} data-alone={names ? undefined : ''}>
      <dt>{kindWord(kind, t)}</dt>
      <dd>
        <ul>
          {shown.map(e => <li key={e.id}><span>{e.title}</span>{names && <small>{names.get(e.project_id)}</small>}</li>)}
        </ul>
        {few.length < items.length && <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('share.changes.less') : t('share.changes.others', { count: items.length - few.length })}</button>}
      </dd>
    </div>
  )
}

/**
 * What became of the work lately (ADR-0198): by day, what was finished, what failed, what
 * was begun and what is new, each by its name. No picture: when it was busy is the strip of
 * days in Analytics.
 */
export default function ShareChanges({ changes, projects }) {
  const { t, lang } = useShareT()
  const [all, setAll] = useState(false)
  const days = changeDays(changes), first = firstDays(days)
  const names = projects.length > 1 ? new Map(projects.map(p => [p.id, p.name])) : null
  // Closing a long list pulls the button up, perhaps past the top of the screen.
  const more = useRef(null), was = useRef(all)
  useEffect(() => {
    if (was.current && !all) more.current?.scrollIntoView?.({ block: 'nearest' })
    was.current = all
  }, [all])
  return (
    <div className={s.changes}>
      {(all ? days : days.slice(0, first)).map(d => (
        <section key={d.day}>
          <h3>{dayWord(d.day, t, lang)}</h3>
          <dl>{d.groups.map(g => <Group key={g.kind} kind={g.kind} items={g.items} names={names} />)}</dl>
        </section>
      ))}
      {first < days.length && <button ref={more} type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('share.changes.less') : t('share.changes.more')}</button>}
    </div>
  )
}
