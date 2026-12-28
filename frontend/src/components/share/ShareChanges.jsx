import { useEffect, useRef, useState } from 'react'
import { changeDays, cutTo, daysFor } from '../../utils/shareChanges'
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
    default: return t('share.changes.commented')
  }
}

function dayWord(day, t, lang) {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const ago = Math.round((today - day) / DAY)
  if (ago === 0) return t('share.changes.today')
  if (ago === 1) return t('share.changes.yesterday')
  // As in Sprints: the year where a day and a month could be another's.
  return new Date(day).toLocaleDateString(lang, { month: 'short', day: 'numeric', ...(ago > 182 && { year: 'numeric' }) })
}

function Group({ kind, items, names, part }) {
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
        {few.length < items.length && <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('share.changes.less') : part ? t('share.changes.unnumbered') : t('share.changes.others', { count: items.length - few.length })}</button>}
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
  const [screens, setScreens] = useState(1)
  const days = changeDays(changes), shown = daysFor(days, screens), all = shown === days.length
  const names = projects.length > 1 ? new Map(projects.map(p => [p.id, p.name])) : null
  // Closing a long list pulls the button up, perhaps past the top of the screen.
  // Opening more puts the reader at the first day of it, where the button was.
  const root = useRef(null), more = useRef(null), pressed = useRef(null)
  useEffect(() => {
    if (pressed.current === 'less') more.current?.scrollIntoView?.({ block: 'nearest' })
    else if (pressed.current != null) root.current?.querySelectorAll('h3')[pressed.current]?.focus({ preventScroll: true })
    pressed.current = null
  }, [screens])
  const press = () => {
    pressed.current = all ? 'less' : shown
    setScreens(all ? 1 : screens + 1)
  }
  return (
    <div ref={root} className={s.changes}>
      {days.slice(0, shown).map(d => (
        <section key={d.day}>
          <h3 tabIndex={-1}>{dayWord(d.day, t, lang)}</h3>
          <dl>{d.groups.map(g => <Group key={g.kind} kind={g.kind} items={g.items} names={names} part={d.part} />)}</dl>
        </section>
      ))}
      {all && changes.cut && <p>{t('share.changes.cut')}</p>}
      {daysFor(days, 1) < days.length && <button ref={more} type="button" aria-expanded={screens > 1} onClick={press}>{all ? t('share.changes.less') : t('share.changes.more')}</button>}
    </div>
  )
}
