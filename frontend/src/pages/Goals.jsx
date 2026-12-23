import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getGoals, getProjects, saveGoal } from '../api/client'
import { qk } from '../api/queryKeys'
import { useNodeTypeMap } from '../hooks/useNodeTypeMap'
import useRidge, { landFor, useWarmLands } from '../scene/useRidge'
import { nextDate, openGoals, readGoal } from '../utils/goalOutlook'
import { nodeHref } from '../utils/nodeHref'
import { refreshInterval, useUiPrefs } from '../utils/uiPrefs'
import Third from '../components/bulletin/Third'
import AllGoals from '../components/goals/AllGoals'
import { ClimbDefs } from '../components/goals/GoalClimb'
import GoalSheet from '../components/goals/GoalSheet'
import Landing from '../components/goals/Landing'
import Story from '../components/goals/Story'
import { dateOf, nextSeason } from '../components/goals/words'
import b from '../components/bulletin/Bulletin.module.css'
import s from '../components/goals/Goals.module.css'

const SEGMENTS = ['headlines', 'landing', 'all']
const NEAR = { at: 0.5, zoom: 2, most: 3.2, foot: 0.56, top: 104, phone: { at: 0.5, zoom: 1, most: 2.6, foot: 0.54, top: 104 } }
const FAR = { wide: true, zoom: 1.15, foot: 0.72 }
const NONE = []
const UNDO_FOR = 8000

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20000)
    return () => clearInterval(id)
  }, [])
  return now
}

/**
 * Goals, told the way the Activity page tells the night (ADR-0181).
 *
 * Three angles on one answer from the server: each goal in turn with what can be done
 * about it, all of them on one line of time to see which will land, and the plain list.
 * A goal is written in one place, the sheet. The footage is the mountain of the first
 * project the goal keeps score from.
 */
export default function Goals() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const prefs = useUiPrefs()
  const types = useNodeTypeMap()
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const segment = SEGMENTS.includes(params.get('view')) ? params.get('view') : 'headlines'
  const go = useCallback(key => setParams(prev => {
    const next = new URLSearchParams(prev)
    if (key === 'headlines') next.delete('view'); else next.set('view', key)
    return next
  }, { replace: true }), [setParams])

  const { data, isError, refetch } = useQuery({
    queryKey: qk.goals(), queryFn: () => getGoals(), refetchInterval: refreshInterval(120000, prefs), staleTime: 30000,
  })
  const { data: all = NONE } = useQuery({ queryKey: qk.projects(), queryFn: getProjects })
  const projects = useMemo(() => all.filter(p => p.status === 'active'), [all])
  const clock = useNow(), now = clock.getTime()
  const goals = useMemo(() => (data || NONE).map(readGoal), [data])
  const open = useMemo(() => openGoals(goals), [goals])
  const [selected, setSelected] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [did, setDid] = useState(null)
  const [busy, setBusy] = useState(false)

  const root = useRef(null)
  const [height, setHeight] = useState(900)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const measure = () => { setHeight(root.current?.clientHeight || window.innerHeight); setNarrow(window.innerWidth <= 900) }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // The picture: the mountain of the first project this goal keeps score from, if that
  // project has one. Anything else is filmed from far back.
  const standing = useMemo(() => new Set(landFor(projects).land.rows.map(r => r.id)), [projects])
  const ownShot = useCallback(goal => goal?.projects.find(id => standing.has(id)) || null, [standing])
  // Until a story says otherwise the picture is the first goal's: raising the whole range
  // first, only to cut away from it a moment later, would double the wait for a picture.
  const [cutTo, setShot] = useState(undefined)
  const shot = cutTo === undefined ? ownShot(open[0]) : cutTo
  const beat = useRef({ shot: null, odd: false })
  if (beat.current.shot !== shot) beat.current = { shot, odd: !beat.current.odd }
  const near = standing.has(shot)
  const { host, svg, tags, ready, current } = useRidge({
    projects: data ? projects : NONE, only: near ? shot : null, mode: 'bare', look: near ? NEAR : FAR, wide: true,
  })
  const others = useMemo(() => [...new Set(open.flatMap(g => g.projects))].filter(id => standing.has(id)).slice(0, 8), [open, standing])
  useWarmLands(projects, others, ready)
  const cut = useCallback(goal => setShot(ownShot(goal)), [ownShot])

  // Where the keyboard goes after something changed: back to the goal's own row.
  const [toRow, setToRow] = useState(null)
  useEffect(() => {
    if (!toRow) return undefined
    let tries = 0
    // The row may not be on the page yet (another angle is still leaving): look until it is.
    const id = setInterval(() => {
      const el = root.current?.querySelector(`[data-goal="${toRow.id}"]`)
        || (++tries > (toRow.id ? 8 : 1) ? root.current?.querySelector('[data-row]') || root.current?.querySelector('[data-tour="goals-new"], [data-new]') : null)
      if (!el) return
      el.focus({ preventScroll: true })
      setToRow(null)
    }, 120)
    return () => clearInterval(id)
  }, [toRow, data])

  // What a sheet read about a goal's work is thrown away, never fetched again here: after
  // a delete there is no such goal to ask about, and asking is a "not found" on screen.
  const refresh = useCallback(() => {
    client.removeQueries({ queryKey: qk.goalWork() })
    return client.invalidateQueries({ queryKey: qk.goals() })
  }, [client])

  // Where the keyboard goes when nothing changed: back to what was pressed, once it can
  // take focus again. A button disabled while saving drops focus on the floor otherwise.
  const returnTo = useRef(null)
  useEffect(() => {
    if (busy || !returnTo.current) return
    const el = returnTo.current()
    returnTo.current = null
    el?.focus?.({ preventScroll: true })
  })

  // What an action did stays on screen for a while, with the way back from it.
  const timer = useRef(0)
  const arm = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => setDid(null), UNDO_FOR) }, [])
  const hold = useCallback(() => clearTimeout(timer.current), [])
  useEffect(() => () => clearTimeout(timer.current), [])
  const change = useCallback(async (goal, patch, kind, words, pressed) => {
    const back = { id: goal.id, target_date: goal.end ? new Date(goal.end).toISOString() : null, status: goal.status }
    // The button itself, not whatever has focus: a click does not focus a button everywhere.
    const from = pressed || document.activeElement
    // Said at once: a press that shows nothing gets pressed again, on something else.
    hold()
    setToRow(null)
    setBusy(true)
    setDid({ said: t('goals.did.saving') })
    try {
      await saveGoal({ id: goal.id, ...patch })
    } catch {
      // Nothing was written, and saying nothing would leave the reader guessing.
      setDid({ said: t('goals.did.failed', { name: goal.name }) })
      returnTo.current = () => (from?.isConnected && from !== document.body ? from : root.current?.querySelector(`[data-goal="${goal.id}"]`))
      setBusy(false)
      arm()
      return
    }
    await refresh()
    setBusy(false)
    setDid({ said: t(`goals.did.${kind}`, words), back, kind, words })
    setToRow({ id: goal.id })
    arm()
  }, [refresh, arm, hold, t])
  const undo = async () => {
    const { back, kind, words } = did
    hold()
    // A row still waiting to take focus from the action before would take it from here.
    setToRow(null)
    setBusy(true)
    // The button stays where it is while it works, so the keyboard is not left nowhere.
    setDid({ said: t('goals.did.saving'), back, kind, words, again: did.again })
    try {
      await saveGoal(back)
    } catch {
      // The bar stays, says what is still true, and offers the same way back again.
      setDid({ said: t(`goals.did.still.${kind}`, words), back, kind, words, again: true })
      returnTo.current = () => root.current?.querySelector('[data-undo]')
      setBusy(false)
      return
    }
    await refresh()
    setBusy(false)
    setDid(null)
    setSelected(back.id)
    setToRow({ id: back.id })
  }

  const act = useCallback((key, goal, pressed) => {
    if (key === 'move') return change(goal, { target_date: new Date(goal.move).toISOString() }, 'moved', { name: goal.name, date: dateOf(goal.move, lang) }, pressed)
    if (key === 'drop') return change(goal, { status: 'cancelled' }, 'dropped', { name: goal.name }, pressed)
    if (key === 'reached') return change(goal, { status: 'completed' }, 'reached', { name: goal.name }, pressed)
    return setSheet({ id: goal.id, want: key === 'setDate' ? 'date' : key === 'attach' ? 'attach' : null })
  }, [change, lang])
  const saved = async (id, deleted) => {
    // Closed before anything is read again, so nothing still on screen asks about a goal
    // that may be gone.
    flushSync(() => setSheet(null))
    if (deleted && selected === sheet?.id) setSelected(null)
    await refresh()
    if (id) setSelected(id)
    // A deleted goal has no row to go back to: the keyboard lands on the first one left.
    setToRow({ id: id || '' })
    if (deleted) { setDid({ said: t('goals.did.deleted', { name: deleted }) }); arm() }
  }
  const pick = id => { setSelected(id); if (segment !== 'headlines') go('headlines'); setToRow({ id }) }
  // On a phone the story is above the list it was picked from: bring it into view, or the
  // press looks as if it did nothing.
  const select = id => {
    setSelected(id)
    if (narrow) setTimeout(() => root.current?.querySelector('[data-tour="goals-story"]')?.scrollIntoView({ block: 'start', behavior: 'auto' }), 220)
  }

  const reached = goals.filter(g => g.status === 'completed' && g.closed && new Date(g.closed).getFullYear() === clock.getFullYear()).length
  const next = nextDate(open, now)
  const empty = data && !open.length
  const footage = segment === 'headlines'
  const room = height - 84 - (height <= 790 ? 300 : 350) - 34
  const name = key => (narrow ? t(`goals.segShort.${key}`) : t(`goals.seg.${key}`))
  const editing = sheet && (sheet.id ? data?.find(g => g.id === sheet.id) : null)

  return (
    <div className={b.scene} data-scene-root ref={root} data-segment={segment}>
      <ClimbDefs />
      <div className={`${b.canvas} ${footage && current ? '' : b.away}`} aria-hidden="true">
        <div className={beat.current.odd ? b.pushAgain : b.push}><div ref={host} className={b.host} /></div>
      </div>
      <svg ref={svg} style={{ display: 'none' }} /><div ref={tags} hidden />
      <div className={`${b.shade} ${footage ? '' : b.studio}`} />

      <nav className={b.tabs} aria-label={t('goals.angles')} data-tour="goals-tabs">
        {SEGMENTS.map(key => (
          <button key={key} type="button" aria-current={segment === key ? 'page' : undefined} onClick={() => go(key)}>{name(key)}</button>
        ))}
        {data && <span>{reached ? t('goals.countReached', { open: open.length, reached }) : t('goals.count', { count: open.length })}</span>}
      </nav>

      {did && (
        <div className={s.undo} role="status" onPointerEnter={hold} onPointerLeave={arm} onFocus={hold} onBlur={arm}>
          <span>{did.said}</span>
          {did.back && <button type="button" data-undo aria-disabled={busy || undefined} onClick={busy ? undefined : undo}>{did.again ? t('goals.did.again') : t('goals.did.undo')}</button>}
        </div>
      )}

      {!data && !isError && <p className={b.sr} role="status">{t('loading')}</p>}
      {isError && !data && (
        <div className={b.desk}>
          <Third id="error" short tag={t('goals.noAnswer')} title={t('goals.error')} line={<button type="button" className={s.link} onClick={() => refetch()}>{t('goals.retry')}</button>} />
        </div>
      )}
      {empty && segment !== 'all' && (
        <div className={b.desk}>
          <Third
            id="none" two tag={t('goals.none.tag')} title={t('goals.none.title', { season: nextSeason(now, t) })}
            line={<>{t('goals.none.line')} <button type="button" className={s.link} data-tour="goals-new" onClick={() => setSheet({ id: null })}>{t('goals.new')}</button></>}
          />
        </div>
      )}
      {data && !empty && segment === 'headlines' && (
        <Story
          open={open} selected={selected} now={now} href={goal => nodeHref({ id: goal.id, type: 'goal' }, types)}
          busy={busy} onSelect={select} onCut={cut} onAct={act} onNew={() => setSheet({ id: null })}
        />
      )}
      {data && !empty && segment === 'landing' && <Landing open={open} now={now} narrow={narrow} room={room} onOpen={pick} />}
      {data && segment === 'all' && <AllGoals open={open} goals={goals} now={now} onEdit={id => setSheet({ id })} onNew={() => setSheet({ id: null })} />}

      <footer className={b.foot}>
        <p className={b.clock}>
          <time>{clock.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
          <small>{clock.toLocaleDateString(lang, { weekday: 'short' })}</small>
        </p>
        {next && (
          <div className={b.due}>
            <b>{t('goals.next')}</b>
            <button type="button" className={s.nextOne} onClick={() => pick(next.id)}>{t('goals.nextOne', { name: next.name, date: dateOf(next.end, lang) })}</button>
          </div>
        )}
      </footer>

      {sheet && (sheet.id ? editing : true) && (
        <GoalSheet key={sheet.id || 'new'} goal={editing || null} want={sheet.want} onClose={() => setSheet(null)} onSaved={saved} />
      )}
    </div>
  )
}
