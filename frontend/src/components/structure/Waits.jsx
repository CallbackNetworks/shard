import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { layoutWaits, waitColumns, waitList } from '../../utils/waitChains'
import s from './Structure.module.css'

const px = n => `${Math.round(n * 10) / 10}px`

/** A task in a chain: its title, how late it is, and its project when that is news. */
function TaskWords({ id, waits, also }) {
  const { t } = useTranslation()
  const task = waits.tasks.get(id), before = waits.prev(id), names = ids => ids.map(x => waits.tasks.get(x).title).join(t('hierarchy.listComma'))
  const known = before.some(x => waits.tasks.get(x).project?.id === task.project?.id)
  const late = task.late && t('hierarchy.wait.late', { days: t('hierarchy.days', { count: task.late }) }), where = !known && task.project?.name
  return (
    <>
      <b>{task.title}</b>
      <span className={s.sr}> {before.length ? t('hierarchy.wait.waitsFor', { names: names(before) }) : !task.needs.length && !task.failed && t('hierarchy.wait.canStart')} </span>
      {(late || task.failed || where) && <small>{late && <em className={s.late}>{late}</em>}{task.failed && <em className={s.failed}>{t('hierarchy.wait.didFail')}</em>}{(late || task.failed) && where && t('hierarchy.comma')}{where}</small>}
      {task.needs.length > 0 && <small><span className={s.sr}>{t('hierarchy.comma')}</span>{t('hierarchy.wait.needsUnshared', { count: task.needs.length })}</small>}
      {task.needed.length > 0 && <small><span className={s.sr}>{t('hierarchy.comma')}</span>{t('hierarchy.wait.neededUnshared', { count: task.needed.length })}</small>}
      {also?.length > 0 && <small>{t('hierarchy.wait.then', { names: names(also) })}</small>}
    </>
  )
}

const sizeOf = col => (col?.big ? s.big : col?.mid ? s.mid : '')

/**
 * How the chains are set out. The height of each task's words is the browser's to say, so
 * they are set once out of sight, read, and only then placed. Null while that is not known;
 * `false` when the chains do not fit a page at all and have to be a list.
 */
export function useWaitPlan(waits, { on, width, floor, over, plate, page, chosen, ready }) {
  const col = useMemo(() => (on && waits?.tasks.size ? waitColumns(waits, width) : null), [on, waits, width])
  const [heights, setHeights] = useState(null), box = useRef(null)
  useLayoutEffect(() => {
    if (!box.current) return
    const next = new Map([...box.current.children].map(el => [el.dataset.measure, el.offsetHeight || 44]))
    setHeights(was => (was?.size === next.size && [...next].every(([id, h]) => was.get(id) === h) ? was : next))
  // `ready`: the same words are another height once their own typeface is in.
  }, [waits, col, ready])
  const sizing = col && <div className={`${s.sizing} ${sizeOf(col)}`} ref={box} aria-hidden="true">{[...waits.tasks.keys()].map(id => <div key={id} data-measure={id} className={s.task} style={{ width: px(col.name) }}><TaskWords id={id} waits={waits} /></div>)}</div>
  // Heights from before will do until the new ones are read, a moment later: a picture that
  // went away in between would take the keyboard with it.
  const known = heights && [...waits.tasks.keys()].every(id => heights.has(id)) ? heights : null
  const plan = useMemo(() => (col && known ? layoutWaits(waits, { heights: known, col, floor, over, plate, page, chosen }) : null), [waits, known, col, floor, over, plate, page, chosen])
  if (!on || !waits?.tasks.size) return { plan: null, sizing: null }
  return { plan: !col || (known && !plan) ? false : plan && { ...plan, col }, sizing }
}

/** What waits for what (ADR-0185): a line for every waiting task, from the one before it. */
export default function Waits({ plan, waits, lit, chosen, onPick }) {
  const dim = on => (lit && !on ? s.dim : '')
  return (
    <div className={`${s.map} ${sizeOf(plan.col)}`} data-tour="structure-map">
      <svg aria-hidden="true" strokeWidth="1.25">
        {plan.strands.map((x, i) => {
          const task = waits.tasks.get(x.id)
          return (
            <g key={i} className={dim(lit?.has(x.id) && lit.has(x.from) && lit.has(x.to))}>
              <path d={x.d} stroke="var(--sc-top, #fff)" strokeOpacity=".5" />
              {x.end && <path d={`M${(x.end.x - 13).toFixed(1)} ${x.end.y}H${x.end.x.toFixed(1)}`} stroke={task.late ? 'var(--late)' : task.failed ? 'var(--fail-ink)' : 'var(--ink)'} strokeWidth="2" />}
            </g>
          )
        })}
      </svg>
      {plan.nodes.map(node => (
        <button
          key={node.id} type="button" data-id={node.id} className={`${s.task} ${dim(lit?.has(node.id))}`} aria-pressed={chosen === node.id}
          style={{ left: px(node.x), top: px(node.y), width: px(plan.col.name) }} onClick={e => onPick(node.id, e.currentTarget)}
        ><TaskWords id={node.id} waits={waits} /></button>
      ))}
    </div>
  )
}

/** The chains as a list: each task under the one it waits for. */
export function WaitsList({ waits, lit, chosen, onPick }) {
  const rows = useMemo(() => waitList(waits), [waits]), list = useRef(null)
  const [at, setAt] = useState([])
  useLayoutEffect(() => {
    const el = list.current
    const read = () => {
      const top = el.getBoundingClientRect().top
      const next = [...el.querySelectorAll('[data-id]')].map(x => { const r = x.getBoundingClientRect(); return [r.top - top, r.bottom - top] })
      setAt(was => (was.length === next.length && was.every((x, i) => x[0] === next[i][0] && x[1] === next[i][1]) ? was : next))
    }
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [rows])
  const dim = on => (lit && !on ? s.dim : '')
  // Past a few steps in, a step is narrower: the words matter more than the stairs.
  const deepest = Math.max(0, ...rows.map(row => row.depth)), step = deepest > 6 ? 130 / deepest : 22
  const inset = depth => (depth ? depth * step + 14 : 0), index = new Map(rows.map((row, i) => [row.id, i]))
  return (
    <div className={s.map} ref={list} data-tour="structure-map">
      <svg aria-hidden="true" stroke="var(--sc-top, #fff)" strokeOpacity=".5" strokeWidth="1.25">
        {rows.map((row, i) => {
          const from = row.parent && at[index.get(row.parent)], to = at[i]
          if (!from || !to) return null
          // It turns in the width of one step, and stops short of the words.
          const x = inset(row.depth - 1) + 4, y = to[0] + 22, end = inset(row.depth) - 6, r = Math.min(8, end - x)
          return <path key={row.id} className={dim(lit?.has(row.id) && lit.has(row.parent))} d={`M${x} ${from[1] - 4}V${y - r}Q${x} ${y} ${x + r} ${y}H${end}`} />
        })}
      </svg>
      {rows.map(row => (
        <button key={row.id} type="button" data-id={row.id} className={`${s.task} ${dim(lit?.has(row.id))}`} style={{ '--in': `${inset(row.depth)}px` }} aria-pressed={chosen === row.id} onClick={e => onPick(row.id, e.currentTarget)}>
          <TaskWords id={row.id} waits={waits} also={row.also} />
        </button>
      ))}
    </div>
  )
}
