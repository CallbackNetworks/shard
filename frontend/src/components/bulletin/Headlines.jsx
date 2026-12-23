import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'
import { hasNodeRole } from '../../constants/nodeRoles'
import { nodeHref, taskHref } from '../../utils/nodeHref'
import { clockOf, orderGroups, shorten, toneOf } from '../../utils/bulletin'
import { groupName, lineOf, tagOf } from './words'
import Third, { useCue } from './Third'
import s from './Bulletin.module.css'

const PACE = 8000

export function storyHref(story, types) {
  const isTask = story.type === 'task' || hasNodeRole(types?.get(story.type), 'task')
  return isTask ? taskHref({ id: story.id, project_id: story.project_id }) : nodeHref({ id: story.id, type: story.type }, types)
}

/**
 * The night one story at a time, with all of it beside you (ADR-0179).
 *
 * The running order is the page: what needs you is at the top of it before anything has
 * moved. Nothing plays until it is asked to, and while it plays it waits for whoever is
 * reading or pointing.
 */
export default function Headlines({ stories, room, selected, onSelect, onCut, onLog }) {
  const { t, i18n } = useTranslation()
  const types = useNodeTypeMap()
  const groups = useMemo(() => orderGroups(stories, room), [stories, room])
  const rows = useMemo(() => groups.flatMap(g => g.shown), [groups])
  const story = rows.find(x => x.id === selected) || rows[0]
  const [shown, leaving] = useCue(story?.id, story)
  const [playing, setPlaying] = useState(false)
  const desk = useRef(null), bar = useRef(null)

  useEffect(() => { onCut(shown?.project_id || null) }, [shown?.id, shown?.project_id, onCut])

  useEffect(() => {
    if (!playing || !story) return undefined
    let frame = 0, last = performance.now(), done = 0
    const tick = now => {
      const passed = Math.min(100, now - last)
      last = now
      const reading = desk.current?.matches(':hover, :focus-within')
      if (!document.hidden && !reading) done += passed / PACE
      bar.current?.style.setProperty('--p', Math.min(1, done))
      if (done >= 1) {
        const next = rows[rows.indexOf(story) + 1]
        // It ends where it began, on what needs you, not on whatever came last.
        if (!next) setPlaying(false)
        onSelect((next || rows[0]).id)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const el = bar.current
    return () => { cancelAnimationFrame(frame); el?.style.removeProperty('--p') }
  }, [playing, story, rows, onSelect])

  const walk = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step || !e.target.closest('[data-row]')) return
    e.preventDefault()
    const all = [...e.currentTarget.querySelectorAll('[data-row]')]
    all[Math.max(0, Math.min(all.length - 1, all.indexOf(e.target.closest('[data-row]')) + step))]?.focus()
  }

  if (!shown) return null
  const project = shown.project_id !== shown.id && shown.project_name
    ? { name: shown.project_name, to: nodeHref({ id: shown.project_id, type: 'project' }, types) } : null
  return (
    <div className={s.desk} ref={desk}>
      <Third
        id={shown.id} leaving={leaving} tag={tagOf(shown, t)} tone={toneOf(shown.kind)} where={project}
        title={shorten(shown.title, 200)} line={lineOf(shown, t, i18n.language)} data-tour="bulletin-story"
        action={{ to: storyHref(shown, types), label: shown.comments ? t('bulletin.readComments') : t('bulletin.open') }}
      />
      <p className={s.sr} aria-live="polite">{`${tagOf(shown, t)}. ${shown.title}`}</p>
      <section className={s.order} aria-label={t('bulletin.order')} onKeyDown={walk} data-tour="bulletin-order">
        <header>
          <span>{t('bulletin.away')}</span>
          {rows.length > 1 && (
            <button type="button" onClick={() => setPlaying(p => !p)}>{playing ? t('bulletin.pause') : t('bulletin.play')}</button>
          )}
        </header>
        {groups.map(g => (
          <div key={g.key}>
            <h2 className={g.key === 'needs_you' ? s.need : undefined}><span>{groupName(g.key, t)}</span><span>{g.total}</span></h2>
            <ol>
              {g.shown.map(x => {
                const on = x === story, tag = tagOf(x, t), tone = toneOf(x.kind)
                // The heading already says it for these two.
                const said = x.kind === 'done' || x.kind === 'working' ? '' : tag
                return (
                  <li key={x.id}>
                    <button
                      type="button" data-row ref={on ? bar : undefined} aria-current={on || undefined}
                      className={`${s.it} ${on ? s.on : ''}`} onClick={() => { setPlaying(false); onSelect(x.id) }}
                    >
                      <time>{clockOf(x.at, i18n.language)}</time>
                      <span>{shorten(x.title, 60)}</span>
                      <em className={tone ? s[`${tone}Ink`] : undefined}>{said}</em>
                    </button>
                  </li>
                )
              })}
              {g.rest > 0 && <li><button type="button" className={s.rest} onClick={onLog}>{t('bulletin.more', { count: g.rest })}</button></li>}
            </ol>
          </div>
        ))}
      </section>
    </div>
  )
}
