import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigationType, useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { attachNodeEdge, detachNodeEdge, getGraphMap, getNodeTypes } from '../api/client'
import { qk } from '../api/queryKeys'
import { useIdentityFocus } from '../context/IdentityFocusContext'
import useClock from '../hooks/useClock'
import useNodeTypeMap from '../hooks/useNodeTypeMap'
import { refreshInterval, useUiPrefs } from '../utils/uiPrefs'
import { readWaits } from '../utils/waitChains'
import { layoutWhere, listRows } from '../utils/whereLayout'
import { litBy, readWork } from '../utils/whereWork'
import Foot from '../components/bulletin/Foot'
import Plate from '../components/structure/Plate'
import Waits, { WaitsList, useWaitPlan } from '../components/structure/Waits'
import Where from '../components/structure/Where'
import WhereList from '../components/structure/WhereList'
import { widthOf } from '../components/structure/measure'
import { isBare, rowName, tailOf, waitWords, whereWords } from '../components/structure/words'
import b from '../components/bulletin/Bulletin.module.css'
import s from '../components/structure/Structure.module.css'

const VIEWS = ['where', 'waits']
/** As much as the server gives in one answer. A slice this long has been cut. */
const LIMIT = 5000
/** Narrower than this and the words and the names do not stand beside each other. */
const PICTURE = 866, PICTURE_MANY = 956, BESIDE = 620

/** The room for a picture, and how tall the window is. */
function useRoom(ref) {
  const [room, setRoom] = useState({ width: 1156, height: 900, tall: 900 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const read = () => {
      const next = { width: el.clientWidth || 1156, height: Math.max(720, window.innerHeight), tall: window.innerHeight }
      setRoom(was => (Object.keys(next).every(key => was[key] === next[key]) ? was : next))
    }
    read()
    window.addEventListener('resize', read)
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    watch?.observe(el)
    return () => { window.removeEventListener('resize', read); watch?.disconnect() }
  }, [ref])
  return room
}

/** Goes up when type that was still loading arrives, since words are measured before they are set. */
function useType() {
  const [ready, setReady] = useState(0)
  useEffect(() => {
    const fonts = document.fonts
    if (!fonts?.addEventListener) return undefined
    const bump = () => setReady(n => n + 1)
    fonts.addEventListener('loadingdone', bump)
    return () => fonts.removeEventListener('loadingdone', bump)
  }, [])
  return ready
}

/**
 * The hierarchy (ADR-0185): where the work is, and what waits for what.
 *
 * One question an angle, one picture, one sentence. A line is one unfinished task on its
 * way from whoever has it to the project it is in, so what is thick is where the work is.
 * The angle and the place being read are in the address, so Back undoes a choice.
 */
export default function StructureMap() {
  const { t, i18n } = useTranslation()
  const prefs = useUiPrefs(), clock = useClock(), client = useQueryClient()
  const { focusTarget } = useIdentityFocus()
  const focusId = focusTarget?.id || null
  const [params, setParams] = useSearchParams()
  const view = VIEWS.includes(params.get('view')) ? params.get('view') : 'where'
  const asked = params.get('at')

  const types = useNodeTypeMap()
  const kinds = useQuery({ queryKey: qk.nodeTypes(), queryFn: getNodeTypes, staleTime: 300000 })
  const map = useQuery({
    queryKey: qk.graphMap('structure'), queryFn: () => getGraphMap({ limit: LIMIT }),
    refetchInterval: refreshInterval(120000, prefs), staleTime: 30000,
  })
  const slice = types.size ? map.data : null
  const broken = !slice && (map.isError || kinds.isError)

  // Late is a matter of days, so the clock is asked again now and then and not on each tick.
  const tick = Math.floor(clock / 6e5)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the hands of the clock are the point
  const now = useMemo(() => new Date(), [slice, tick])
  const work = useMemo(() => (slice ? readWork(slice, types, { now, focusId }) : null), [slice, types, now, focusId])
  const waits = useMemo(() => (slice ? readWaits(slice, types, { now, keep: focusId ? new Set(work.projects.map(p => p.id)) : null }) : null), [slice, types, now, focusId, work])

  // A link to something that is gone, or that the focus leaves out, shows everything.
  const at = !asked || !work ? null : view === 'waits' ? (waits.tasks.has(asked) ? asked : null) : work.has(asked) ? asked : null
  const [copy, setCopy] = useState(0)
  const place = `${view} ${focusId}`
  // Which folded group is open, and which of the pages of chains is on screen.
  const [aside, setAside] = useState({ place, open: null, page: 0 })
  const { open, page } = aside.place === place ? aside : { open: null, page: 0 }

  const root = useRef(null), field = useRef(null)
  const room = useRoom(field), type = useType()
  const words = useMemo(() => ({
    name: row => widthOf(rowName(row, t)),
    tail: row => tailOf(row, t).reduce((n, part) => n + 8 + widthOf(part.text, { size: 14 }), 0),
    stop: id => widthOf(work.place(id).name, { weight: 500 }) + 8 + widthOf(String(work.under(id).length), { size: 14 }),
    none: widthOf(t('hierarchy.noPersona')),
    ends: id => work.place(id).type === 'identity',
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `type`: the same words are another width in another face
  }), [work, t, type, i18n.language])

  // The words are set first and the picture takes the room they leave, so it stays put
  // whatever they come to say.
  const low = room.tall < 800
  const plate = low ? 440 : Math.round(Math.min(470, Math.max(330, (room.width + 284) * 0.324)))
  const over = room.height - 78 - (low ? 262 : 300)
  const bare = !!work && (view === 'where' ? isBare(work) : !waits.tasks.size)
  const people = work ? [...work.through.keys()].filter(id => work.place(id).type === 'identity').length : 0
  const roomy = room.width >= (view === 'where' && people > 6 ? PICTURE_MANY : PICTURE)
  const plan = useMemo(() => (work && view === 'where' && roomy && !bare ? layoutWhere(work, { width: room.width, height: room.height, plate, over, words, open, chosen: at }) : null), [work, view, roomy, bare, room.width, room.height, plate, over, words, open, at])
  const waiting = useWaitPlan(waits, { on: view === 'waits' && roomy, width: room.width, floor: room.height - 72, over, plate, page, chosen: at, ready: type })
  const list = !!work && !bare && (view === 'where' ? !plan : !roomy || waiting.plan === false)
  const beside = room.width >= BESIDE
  const rows = useMemo(() => (work && list && view === 'where' ? listRows(work, { open, chosen: at }) : []), [work, list, view, open, at])

  const lit = useMemo(() => {
    if (!at) return null
    return view === 'where' ? litBy(work, at) : new Set([at, ...waits.after(at), ...waits.before(at)])
  }, [at, view, work, waits])
  const none = useMemo(() => {
    if (!plan) return ''
    const last = Math.max(0, ...plan.rows.map(row => row.path.length)) - 1
    const ids = plan.stops.map(stop => stop.bundles[0].path[last]).filter(Boolean)
    return t(ids.length && ids.every(id => work.place(id).type === 'identity') ? 'hierarchy.noPersona' : 'hierarchy.noStop')
  }, [plan, work, t])

  const say = { t, types, focusId, name: focusTarget?.name }
  const spoken = !work ? null : view === 'where' ? whereWords(work, at, say) : waitWords(waits, at || waiting.plan?.start || waits.first[0], !!at, say)

  // ---- choosing ----
  const address = useCallback(next => {
    const to = { view, at: null, ...next }
    return Object.fromEntries(Object.entries({ view: to.view === 'where' ? null : to.view, at: to.at }).filter(([, v]) => v))
  }, [view])
  const buttons = useCallback(id => [...(root.current?.querySelectorAll('[data-id]') || [])].filter(el => el.dataset.id === id), [])
  // What was pressed stays where it was pressed, clear of the words, whatever they grew to.
  // `at` is what is picked out once it is done. The router changes the address after this
  // state, so until then the page is still laid out for what was picked before.
  const [hold, setHold] = useState(null), held = useRef(null)
  // Room kept over the list where the words shrank and there is nothing left to scroll back:
  // only while something is picked out, and given up first when there is.
  const spot = `${view} ${at}`, [short, setShort] = useState({ spot, by: 0 })
  const spare = short.spot === spot && !beside ? short.by : 0
  useLayoutEffect(() => {
    if (!hold || held.current === hold || hold.at !== at) return
    held.current = hold
    const all = buttons(hold.id), el = all[hold.copy] || all[0] || (hold.group && root.current.querySelector(`[data-open="${CSS.escape(hold.group)}"]`))
    if (!el) { root.current.querySelector('h1')?.focus({ preventScroll: true }); return }
    el.focus({ preventScroll: true })
    const box = document.getElementById('main-content')
    if (!list || !box) return
    const words = root.current.querySelector('[data-tour="structure-answer"]').getBoundingClientRect()
    const clear = beside || room.tall < 600 || !at ? 12 : words.height + 68
    const { top, bottom } = el.getBoundingClientRect()
    // Not pressed but named by the address: only brought in when it is out of sight.
    if (hold.y == null && top >= clear && bottom <= window.innerHeight - 60) return
    const to = box.scrollTop + top - Math.max(Math.min(hold.y ?? window.innerHeight * 0.45, window.innerHeight - 120), clear)
    const by = at && !beside ? Math.max(0, spare - to) : 0
    box.scrollTop = to - spare + by
    if (by || short.by) setShort({ spot, by })
  // Only once for each press: what the page does afterwards is not this one's to undo.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hold, at])
  // What was filed, and the way back from it, until something else is chosen.
  const [did, setDid] = useState(null)
  const go = useCallback(next => { setDid(null); setParams(address(next)) }, [address, setParams])
  const release = useCallback(() => {
    const all = at ? buttons(at) : [], from = all[copy] || all[0]
    setAside({ place, open: null, page })
    if (at) go({})
    setHold({ id: at, at: null, group: open, copy: Math.max(0, all.indexOf(from)), y: from?.getBoundingClientRect().top })
  }, [at, copy, open, page, place, buttons, go])
  const pick = useCallback((id, el, nth = 0) => {
    if (id === at && nth === copy) return release()
    setCopy(nth)
    go({ at: id })
    return setHold({ id, at: id, copy: buttons(id).indexOf(el), y: el.getBoundingClientRect().top })
  }, [at, copy, buttons, go, release])
  // A fold opens in place, with what it is under picked out when it is under something.
  const unfold = useCallback((row, el) => {
    const over = row.path.at(-1) || null
    setAside({ place, open: over || 'loose', page })
    go({ at: over })
    setHold({ id: over || (row.fold[0].row || row.fold[0]).id, at: over, copy: 0, y: el.getBoundingClientRect().top })
  }, [place, page, go])

  // Back puts the keyboard on what the address now names, or on what it left, and so does
  // coming back to this page from another.
  const was = useRef({ spot: null, at: null }), how = useNavigationType()
  useEffect(() => {
    const before = was.current
    was.current = { spot, at }
    if (before.spot !== spot && how === 'POP' && (at || before.at)) setHold({ id: at || before.at, at, copy: 0 })
  }, [spot, at, how])

  useEffect(() => {
    if (!at && !open) return undefined
    const hear = e => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"], [aria-modal="true"]')) return
      release()
    }
    document.addEventListener('keydown', hear)
    return () => document.removeEventListener('keydown', hear)
  }, [at, open, release])

  // The rail is lettering over this page, as it is over a picture.
  useEffect(() => {
    document.documentElement.setAttribute('data-scene', 'on')
    return () => document.documentElement.removeAttribute('data-scene')
  }, [])

  // While the words are held at the top of a phone, a row reached by keyboard stops below them.
  const stuck = list && !beside && !!at && room.tall >= 600
  useEffect(() => {
    const box = document.getElementById('main-content'), el = root.current?.querySelector('[data-tour="structure-answer"]')
    if (!stuck || !box || !el) return undefined
    box.style.scrollPaddingTop = `${Math.ceil(el.getBoundingClientRect().height) + 68}px`
    return () => { box.style.scrollPaddingTop = '' }
  }, [stuck, at, spoken?.title])

  // ---- filing something where it already belongs, and back ----
  const [busy, setBusy] = useState(false)
  const refresh = () => Promise.all([qk.graphMap(), qk.ancestry(), qk.projects()].map(queryKey => client.invalidateQueries({ queryKey })))
  const file = async ({ id, under }, undo = false) => {
    const names = { name: work.place(id).name, other: (work.place(under) || work.holders.find(x => x.id === under))?.name || did?.other }
    setBusy(true)
    setDid({ said: t('hierarchy.file.saving') })
    try {
      await (undo ? detachNodeEdge(under, id, 'contains') : attachNodeEdge(under, { target_id: id, rel_type: 'contains' }))
    } catch {
      setDid(undo ? { said: t('hierarchy.file.stuck', names), back: { id, under }, other: names.other } : { said: t('hierarchy.file.failed', names) })
      setBusy(false)
      return
    }
    await refresh()
    setBusy(false)
    setDid(undo ? null : { said: t('hierarchy.file.did', names), back: { id, under }, other: names.other })
    // The button that did this is gone with what it said.
    setHold({ id, at, copy: 0 })
  }

  // Asking again takes the button away, so the answer takes the keyboard.
  const again = useRef(false)
  useEffect(() => {
    if (!again.current || (!slice && !broken)) return
    again.current = false
    root.current.querySelector('h1')?.focus({ preventScroll: true })
  }, [slice, broken])

  const dashed = plan?.strands.some(strand => strand.dashed.length)
  // Empty space lets go, as Escape does.
  const onEmpty = e => { if ((at || open) && !e.target.closest('button, a, nav, section, footer')) release() }
  const everything = focusTarget ? focusTarget.name : t('hierarchy.everything')
  return (
    <div className={`${b.scene} ${s.page} ${list ? s.list : ''} ${list && beside ? s.beside : ''} ${stuck ? s.held : ''} ${bare || broken ? s.bare : ''}`} style={{ '--plate-w': `${plate}px` }} ref={root} data-segment={view} onClick={onEmpty}>
      <div className={`${b.shade} ${b.studio}`} />
      <div className={s.field} ref={field} aria-hidden="true" />
      <nav className={b.tabs} aria-label={t('hierarchy.questions')} data-tour="structure-questions">
        {VIEWS.map(key => <button key={key} type="button" aria-current={view === key ? 'page' : undefined} onClick={() => view !== key && go({ view: key })}>{t(`hierarchy.ask.${key}`)}</button>)}
      </nav>

      {!slice && !broken && <p className={s.loading} role="status">{t('loading')}</p>}
      {broken && (
        <div className={s.desk}>
          <Plate words={{ tag: t('hierarchy.noAnswer'), title: t('hierarchy.error'), actions: [{ press: () => { again.current = true; map.refetch(); kinds.refetch() }, label: t('hierarchy.retry') }] }} />
        </div>
      )}
      {spoken && (
        <div className={s.desk} style={spare ? { marginBottom: spare } : undefined}>
          <Plate words={spoken} everything={bare && !focusTarget ? null : view === 'waits' && spoken.path ? spoken.path : everything} onAll={at && !bare ? release : null} onFile={file} busy={busy} />
        </div>
      )}
      {/* What the tour points at: the picture without the words that lie over its corner. */}
      {!bare && !list && (plan || waiting.plan) && <i className={s.lines} style={{ height: over - 96 }} data-tour="structure-lines" />}
      {plan && !bare && <Where plan={plan} work={work} lit={lit} chosen={at} none={none} onPick={pick} onOpen={unfold} />}
      {list && view === 'where' && <WhereList rows={rows} work={work} lit={lit} chosen={at} copy={copy} onPick={pick} onOpen={unfold} />}
      {view === 'waits' && !list && waiting.plan && <Waits plan={waiting.plan} waits={waits} lit={lit} chosen={at} onPick={pick} />}
      {view === 'waits' && list && <WaitsList waits={waits} lit={lit} chosen={at} onPick={pick} />}
      {waiting.sizing}

      <Foot now={clock}>
        {did && (
          <div className={s.undo} role="status">
            <span>{did.said}</span>
            {did.back && <button type="button" aria-disabled={busy || undefined} onClick={busy ? undefined : () => file(did.back, true)}>{t('hierarchy.file.undo')}</button>}
          </div>
        )}
        {dashed && <span className={s.key}><svg width="30" height="2" aria-hidden="true"><path d="M0 1H30" stroke="currentColor" strokeDasharray="7 4" /></svg>{t('hierarchy.dash')}</span>}
        {view === 'waits' && !bare && waiting.plan && (waiting.plan.left > 0 || page > 0) && <button type="button" onClick={() => { setAside({ place, open: null, page: waiting.plan.left ? page + 1 : 0 }); if (at) go({}) }}>{waiting.plan.left ? t('hierarchy.wait.more', { count: waiting.plan.left }) : t('hierarchy.wait.back')}</button>}
        {view === 'waits' && !bare && spoken && <span>{t(list ? 'hierarchy.wait.readList' : 'hierarchy.wait.read')}</span>}
        {slice?.nodes.length >= LIMIT && <span>{t('hierarchy.truncated', { count: LIMIT })}</span>}
      </Foot>
    </div>
  )
}
