import { useState } from 'react'
import useWidth from '../../hooks/useWidth'
import { readSprint } from '../../utils/sprint'
import SprintLine from './SprintLine'
import { useShareT } from './shareLang'
import s from './ShareSprints.module.css'

/** The last few say how it usually goes; a year of them is a report. */
const PAST = 6

function when(sprint, t, lang) {
  const date = day => new Date(day).toLocaleDateString(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  if (!sprint.begun) return t('share.sprint.starts', { date: date(sprint.start) })
  if (sprint.left == null) return null
  if (sprint.left < 0) return t('share.sprint.ended', { date: date(sprint.end) })
  return sprint.left === 0 ? t('share.sprint.today') : t('share.sprint.left', { count: sprint.left })
}

function Current({ name, sprint, narrow }) {
  const { t, lang } = useShareT()
  const [at, setAt] = useState(null)
  const [box, width] = useWidth()
  const rest = [t('share.sprint.done', { name, done: sprint.done, count: sprint.total }), when(sprint, t, lang)].filter(Boolean).join(t('scene.comma'))
  const day = sprint.seen[at]
  const said = day ? t('share.sprint.read', { date: new Date(day.date).toLocaleDateString(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' }), count: day.remaining }) : rest
  const height = narrow ? 170 : 200
  return (
    <>
      <p className={s.said} data-rest={rest}><span>{said}</span></p>
      {sprint.moved && (
        <>
          <div ref={box} style={{ height }}>
            {width > 0 && <SprintLine sprint={sprint} width={width} height={height} narrow={narrow} at={at} onAt={setAt} said={said} />}
          </div>
          <p className={s.key}><span>{t('share.sprint.unfinished')}</span>{sprint.end && <span>{t('share.sprint.pace')}</span>}</p>
        </>
      )}
    </>
  )
}

/**
 * How the sprints go (ADR-0198): the one under way, and under it what the ones before it
 * finished of what they took on, all on one scale.
 */
export default function ShareSprints({ rows, narrow }) {
  const { t } = useShareT()
  const many = rows.length > 1
  return (
    <div className={s.all} data-many={many || undefined}>
      {rows.map(({ id, project, current, past }) => {
        const most = Math.max(1, ...past.map(c => c.total_tasks))
        return (
          <div key={id} className={s.sprints}>
            {many && <h4>{project}</h4>}
            {current && <Current name={current.cycle} sprint={readSprint(current)} narrow={narrow || many} />}
            {past.length > 0 && (
              <ul>
                {past.slice(-PAST).reverse().map(c => (
                  <li key={c.cycle_id}>
                    <span>{c.name}</span>
                    <small>{t('share.sprint.of', { done: c.completed_tasks, count: c.total_tasks })}</small>
                    <i style={{ width: `${c.total_tasks / most * 100}%` }}><i style={{ width: `${c.total_tasks ? c.completed_tasks / c.total_tasks * 100 : 0}%` }} /></i>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
