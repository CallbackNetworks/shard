import { useState } from 'react'
import useWidth from '../../hooks/useWidth'
import { dateOf } from '../../utils/readerDay'
import SprintLine from './SprintLine'
import { useShareT } from './shareLang'
import { whole } from './utils'
import s from './ShareSprints.module.css'

/** The last few say how it usually goes; a year of them is a report. */
const PAST = 6
/** More dashes than this in a row are no longer dashes. */
const DASHES = 60

/** What a block takes of the page, near enough to set two columns side by side. */
const tall = r => 28 + (r.current ? 34 : 0) + (r.current?.read.moved ? 230 : 0) + Math.min(PAST, r.past.length) * 44 + 40

/** Two columns that end near each other, the pictures at the top of both. */
function columns(rows) {
  const sides = [[], []], height = [0, 0]
  const pictured = r => (r.current?.read.moved ? 0 : 1)
  for (const r of [...rows].sort((a, b) => pictured(a) - pictured(b))) {
    const side = height[1] < height[0] ? 1 : 0
    sides[side].push(r)
    height[side] += tall(r)
  }
  return sides
}

function when(sprint, t, lang) {
  if (!sprint.begun) return [t('share.sprint.starts', { date: dateOf(sprint.first, lang) })]
  if (sprint.left == null) return []
  if (sprint.left < 0) return [t('share.sprint.ended', { date: dateOf(sprint.last, lang) })]
  if (sprint.left === 0) return [t('share.sprint.today')]
  return [t('share.sprint.left', { count: sprint.left }), ...(sprint.behind ? [t('share.sprint.behind', { count: sprint.behind })] : [])]
}

function Current({ name, sprint, narrow }) {
  const { t, lang } = useShareT()
  const [at, setAt] = useState(null)
  const [box, width] = useWidth()
  const rest = whole([t('share.sprint.done', { name, done: sprint.done, count: sprint.total }), ...when(sprint, t, lang)].join(t('scene.comma')) + t('scene.stop'))
  const said = at == null ? rest : t('share.sprint.read', { date: dateOf(sprint.first + at, lang), count: sprint.seen[at] }) + t('scene.stop')
  const height = narrow ? 186 : 216
  return (
    <>
      <p className={s.said} data-reading={at != null || undefined} data-rest={rest}><span>{said}</span></p>
      {sprint.moved && (
        <>
          <div ref={box} style={{ height }}>
            {width > 0 && <SprintLine sprint={sprint} width={width} height={height} narrow={narrow} at={at} onAt={setAt} said={said} />}
          </div>
          <p className={s.key}><span>{t('share.sprint.unfinished')}</span>{sprint.last != null && <span>{t('share.sprint.pace')}</span>}</p>
        </>
      )}
    </>
  )
}

/** What a sprint finished of what it took on, a dash a task. */
function Past({ cycle, most }) {
  const { t } = useShareT()
  const { name, total_tasks: total, completed_tasks: done } = cycle
  return (
    <li>
      <span>{name}</span>
      <small>{t('share.sprint.of', { done, count: total })}</small>
      <i style={{ '--share': total / most }}>
        {most > DASHES
          ? <b style={{ flexGrow: done, maxWidth: 'none' }} data-done="" />
          : Array.from({ length: total }, (_, i) => <b key={i} data-done={i < done ? '' : undefined} />)}
        {most > DASHES && total > done && <b style={{ flexGrow: total - done, maxWidth: 'none' }} />}
      </i>
    </li>
  )
}

/**
 * How the sprints go (ADR-0198): the one under way, and under it what the ones before it
 * finished of what they took on.
 */
export default function ShareSprints({ rows, narrow }) {
  const many = rows.length > 1, slim = narrow || many
  const block = ({ id, project, current, past }) => {
    const shown = past.slice(-PAST).reverse(), most = Math.max(1, ...shown.map(c => c.total_tasks))
    return (
      <div key={id} className={s.sprints}>
        {many && <h4>{project}</h4>}
        {current && <Current name={current.name} sprint={current.read} narrow={slim} />}
        {shown.length > 0 && <ul>{shown.map(c => <Past key={c.cycle_id} cycle={c} most={most} />)}</ul>}
      </div>
    )
  }
  return (
    <div className={s.all} data-many={many || undefined} style={{ '--out': slim ? '44px' : '96px' }}>
      {many && !narrow ? columns(rows).map((side, i) => <div key={i} className={s.side}>{side.map(block)}</div>) : <div className={s.side}>{rows.map(block)}</div>}
    </div>
  )
}
