import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { bulkRetryDeliveries, getAllDeliveries, getDeliverySummary, purgeDeliveries, retryDelivery } from '../api/client'
import { qk } from '../api/queryKeys'
import useClock from '../hooks/useClock'
import { refreshInterval, useUiPrefs } from '../utils/uiPrefs'
import { DAY, DAYS, boardOf, fromSummary, gapsOf, leadOf } from '../utils/deliveryStanding'
import Foot from '../components/bulletin/Foot'
import Lines from '../components/deliveries/Lines'
import Sent from '../components/deliveries/Sent'
import { plateWords } from '../components/deliveries/words'
import b from '../components/bulletin/Bulletin.module.css'
import s from '../components/deliveries/Deliveries.module.css'

const ONLY = ['all', 'missed', 'again']
/** What the list asks the server for under each choice. */
const STATUS = { missed: 'failed,dead,pending', again: 'failed' }
const PAGE = 50
/** Narrower than this the lines go under the names; narrower still, the words go over both. */
const STACK = 1150, SLIM = 700

const scroller = () => document.getElementById('main-content')

function useWidth() {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const read = () => setWidth(window.innerWidth)
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  return width
}

function Acts({ actions, busy, onAct }) {
  return (
    <div className={s.do}>
      {actions.map(a => (a.to
        ? <Link key={a.label} to={a.to}>{a.label}</Link>
        : <button key={a.label} type="button" data-act={a.act} disabled={a.disabled} aria-disabled={busy || undefined} onClick={busy || a.disabled ? undefined : () => onAct(a)}>{a.label}</button>))}
    </div>
  )
}

/**
 * Webhook deliveries (ADR-0186): does it arrive, and what was sent.
 *
 * One line for each place Shard sends to. It runs while things arrive and stops where
 * they stopped, and the words say which place, since when, why, and what can be done.
 * The angle, the place picked out and the list's filters are in the address.
 */
export default function WebhookLogs() {
  const { t, i18n } = useTranslation()
  const prefs = useUiPrefs(), clock = useClock(), client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'log' ? 'log' : 'arrive'
  const only = ONLY.includes(params.get('only')) ? params.get('only') : 'all'
  const to = params.get('to') || ''
  const width = useWidth(), stack = width < STACK, slim = width < SLIM

  const summary = useQuery({ queryKey: qk.deliverySummary(), queryFn: getDeliverySummary, refetchInterval: refreshInterval(60000, prefs), staleTime: 15000 })
  const read = useMemo(() => (summary.data ? fromSummary(summary.data) : null), [summary.data])
  const now = read?.now ?? 0

  // A re-send that has just failed outweighs what got through before it.
  const [halted, setHalted] = useState(() => new Set())
  // The order the places were first drawn in, kept while the page is up.
  const order = useRef(null)
  const board = useMemo(() => {
    if (!read) return null
    const next = boardOf(read.places, { order: order.current, halted })
    order.current = next.map(x => x.p.id)
    return next
  }, [read, halted])

  const asked = params.get('at')
  const at = board?.some(x => x.p.id === asked) ? asked : null
  const [top, setTop] = useState(null)
  const [sure, setSure] = useState(null), [did, setDid] = useState(null), [busy, setBusy] = useState(null)
  const [turn, setTurn] = useState(0), [said, setSaid] = useState('')
  const lead = board ? leadOf(board) : null
  // On a phone the answer opens under the name, unless the words above already give it.
  const below = slim && !!at && top !== at && lead !== at
  const say = { t, lang: i18n.language, now, at, sure, did }
  const words = board ? plateWords(board, { ...say, top: below }) : null
  const answer = board && below ? plateWords(board, say) : null

  // ---- the list ----
  const [open, setOpen] = useState(null), [old, setOld] = useState(null)
  const since = useMemo(() => (now ? new Date(Math.floor(now / 36e5) * 36e5 - DAYS * DAY).toISOString() : null), [now])
  const list = useInfiniteQuery({
    queryKey: qk.allDeliveries(only, to, since),
    queryFn: ({ pageParam }) => getAllDeliveries({ ...(STATUS[only] && { status: STATUS[only] }), ...(to && { integration_id: to }), since, limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
    enabled: view === 'log' && !!since, placeholderData: was => was, refetchInterval: refreshInterval(60000, prefs),
  })
  // A row that moved from one page to the next between two fetches is shown once.
  // A test is in the whole log and in neither slice: it is not a notification that was missed.
  const rows = useMemo(() => [...new Map((list.data?.pages || []).flat().filter(row => only === 'all' || row.event !== 'test').map(row => [row.id, row])).values()], [list.data, only])
  const title = useMemo(() => {
    if (!read) return ''
    const place = read.places.find(p => p.id === to), name = place?.name
    const of = place ? [place] : read.places, all = of.flatMap(p => p.sent), tests = of.reduce((n, p) => n + p.tests, 0)
    if (!all.length && !tests) return place ? t('deliveries.logNone', { name }) : t('deliveries.none')
    const missed = all.filter(x => x.state !== 'ok'), cut = missed.filter(x => x.state === 'cut').length
    const count = only === 'all' ? all.length + tests : only === 'again' ? all.filter(x => x.state === 'again').length : missed.length
    if (only === 'again') return count ? t('deliveries.logTry', { count }) : t('deliveries.logTry0')
    if (only === 'missed' && cut) return cut === count ? t('deliveries.logUnsure', { count }) : t('deliveries.logMixed', { count })
    if (only === 'missed') return count ? t(place ? 'deliveries.logToMissed' : 'deliveries.logMissed', { count, name }) : t(place ? 'deliveries.logToMissed0' : 'deliveries.logMissed0', { name })
    return t(place ? 'deliveries.logTo' : 'deliveries.logAll', { count, name })
  }, [read, only, to, t])

  // ---- the address ----
  const root = useRef(null), desk = useRef(null)
  const go = useCallback((next, replace) => {
    const want = { view, at, only, to, ...next }
    const put = { view: want.view === 'log' ? 'log' : null, at: want.view === 'log' ? null : want.at, only: want.view === 'log' && want.only !== 'all' ? want.only : null, to: want.view === 'log' ? want.to : null }
    setParams(Object.fromEntries(Object.entries(put).filter(([, v]) => v)), { replace })
  }, [view, at, only, to, setParams])

  // After a press: where the keyboard goes, and the name under the finger stays put.
  const next = useRef(null)
  const then = useCallback((focus, hold) => { next.current = { focus, hold } }, [])
  useLayoutEffect(() => {
    const todo = next.current
    if (!todo) return
    next.current = null
    // What was pressed may be gone by now (a row that arrived leaves the list of misses).
    // The headline to go to is the one under the name, where the answer opened there.
    const find = sel => root.current?.querySelector(sel)
    const el = todo.focus && ((todo.focus === 'h1' && find(`.${s.ans} h2`)) || find(todo.focus) || find('h1'))
    el?.focus({ preventScroll: true })
    const box = scroller()
    if (!stack || !box) return
    const name = todo.hold && root.current.querySelector(`[data-id="${CSS.escape(todo.hold.id)}"]`)
    if (name) box.scrollTop += name.getBoundingClientRect().top - todo.hold.top
    // The answer was pressed for, so it is brought into sight.
    const read = root.current.querySelector(`.${s.ans}`) || (todo.hold?.words && desk.current)
    if (!read) return
    const r = read.getBoundingClientRect(), over = r.bottom + 16 - window.innerHeight
    if (read === desk.current) { if (r.top < 0 || r.top > window.innerHeight * 0.6) box.scrollTop += r.top - 12 } else if (over > 0) box.scrollTop += Math.min(over, (name?.getBoundingClientRect().top ?? over) - 16)
  })

  const pick = useCallback((id, el) => {
    const hold = el ? { id, top: el.getBoundingClientRect().top } : null
    setTop(null); setSure(null)
    go({ at: at === id ? null : id })
    then(`[data-id="${CSS.escape(id)}"]`, hold)
  }, [at, go, then])
  const release = useCallback(() => {
    if (!at) return
    const id = at
    setTop(null); setSure(null)
    go({ at: null })
    then(stack ? `[data-id="${CSS.escape(id)}"]` : 'h1')
  }, [at, stack, go, then])

  const refresh = () => Promise.all([qk.deliverySummary(), qk.allDeliveries()].map(queryKey => client.invalidateQueries({ queryKey })))
  const halt = (id, yes) => setHalted(was => { const set = new Set(was); if (yes) set.add(id); else set.delete(id); return set })
  const act = async a => {
    const place = board?.find(x => x.p.id === a.id)
    // From the words on a phone, the place they name becomes the place they are about.
    if (a.act === 'pick') { if (slim) setTop(a.id); setSure(null); go({ at: a.id }); then('h1', { words: true }); return }
    if (a.act === 'log') { setOpen(null); go({ view: 'log', to: a.id, only: a.only ? 'missed' : 'all' }); then('h1'); scroller()?.scrollTo?.(0, 0); return }
    if (a.act === 'ask') { setSure(a.id); if (at !== a.id) go({ at: a.id }); then('[data-act="nosend"]'); setSaid(t('deliveries.ask')); return }
    if (a.act === 'nosend') { setSure(null); then('[data-act="ask"]'); return }
    if (a.act === 'reload') { summary.refetch(); return }
    setBusy(a.id)
    if (a.act === 'try') {
      setDid({ id: a.id, s: 'busy' })
      const first = place.r.m[0]
      const ok = await retryDelivery(first.id).then(row => row.status === 'success', () => false)
      halt(a.id, !ok)
      await refresh()
      setDid({ id: a.id, s: ok ? 'worked' : 'no' })
      setSaid(ok ? t('deliveries.worked', { name: place.p.name }) : t('deliveries.still'))
    }
    if (a.act === 'rest') {
      const cut = place.r.s === 'unsure'
      const got = await bulkRetryDeliveries(a.id).catch(() => ({ stopped: true, succeeded: 0, why: null }))
      halt(a.id, got.stopped)
      await refresh()
      setSure(null)
      setDid(got.stopped ? { id: a.id, s: 'halt', n: got.succeeded, why: got.why } : { id: a.id, s: 'all', cut })
      setSaid(got.stopped ? t(got.succeeded ? 'deliveries.halt' : 'deliveries.halt0', { name: place.p.name }) : t(cut ? 'deliveries.sentCut' : 'deliveries.sentAll'))
    }
    if (at !== a.id) go({ at: a.id })
    setBusy(null)
    then('h1')
  }

  const resend = async row => {
    setBusy(row.id)
    const ok = await retryDelivery(row.id).then(got => got.status === 'success', () => false)
    // A test sent again says nothing about the place's notifications (ADR-0190).
    if (row.event !== 'test') halt(row.integration_id, !ok)
    await refresh()
    setBusy(null)
    setDid({ id: row.id, s: ok ? 'worked' : 'no' })
    setSaid(t(ok ? 'deliveries.resent' : 'deliveries.resentNo'))
    then(`[data-row="${CSS.escape(row.id)}"]`)
  }
  const onOld = async what => {
    if (what === 'ask') { setOld('ask'); then('[data-old="no"]'); return }
    if (what === 'no') { setOld(null); then('[data-old="ask"]'); return }
    const ok = await purgeDeliveries(30).then(() => true, () => false)
    await refresh()
    setOld(ok ? 'done' : 'failed')
    setSaid(t(ok ? 'deliveries.oldDone' : 'deliveries.oldFailed'))
    then('[data-old="said"]')
  }

  useEffect(() => {
    const hear = e => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"], [aria-modal="true"]')) return
      if (sure) { setSure(null); then('[data-act="ask"]') } else if (old === 'ask') { setOld(null); then('[data-old="ask"]') } else if (view === 'log' && open) { const id = open; setOpen(null); then(`[data-row="${CSS.escape(id)}"]`) } else if (view === 'arrive' && at) {
        const id = at
        setTop(null)
        go({ at: null })
        then(`[data-id="${CSS.escape(id)}"]`)
      }
    }
    document.addEventListener('keydown', hear)
    return () => document.removeEventListener('keydown', hear)
  }, [sure, old, view, open, at, go, then])

  // The rail is lettering over this page, as it is over a picture.
  useEffect(() => {
    document.documentElement.setAttribute('data-scene', 'on')
    return () => document.documentElement.removeAttribute('data-scene')
  }, [])

  const bare = !!words?.bare, hasWords = !!words
  // Where the words stand, for the lines that run beside them.
  const [room, setRoom] = useState(null)
  useLayoutEffect(() => {
    const scene = root.current, plate = desk.current
    if (stack || !scene || !plate) { setRoom(null); return undefined }
    const measure = () => {
      const box = scene.getBoundingClientRect(), d = plate.getBoundingClientRect()
      const got = { width: box.width, height: box.height, x0: Math.round(d.left - box.left), deskTop: Math.round(d.top - box.top), deskRight: Math.round(d.right - box.left) }
      setRoom(was => (was && Object.keys(got).every(k => was[k] === got[k]) ? was : got))
    }
    measure()
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    watch?.observe(scene); watch?.observe(plate)
    return () => watch?.disconnect()
  }, [stack, view, hasWords, bare])

  const broken = !read && summary.isError
  const marks = useMemo(() => {
    if (!board) return {}
    const all = board.flatMap(x => x.p.sent)
    return { gap: board.some(x => gapsOf(x.p, now, { back: x.r.s === 'back' }).length), miss: all.some(x => x.state !== 'ok' && x.state !== 'cut'), cut: all.some(x => x.state === 'cut') }
  }, [board, now])
  const shown = view === 'log' ? 'list' : bare || broken ? 'bare' : 'pic'
  const onEmpty = e => { if (view === 'arrive' && at && !stack && !e.target.closest('button, a, section, nav, footer')) release() }
  const plate = broken ? { tag: t('deliveries.tag.noAnswer'), title: t('deliveries.error'), lines: [], actions: [{ act: 'reload', label: t('deliveries.retry') }] } : words

  return (
    <div className={`${b.scene} ${s.page} ${stack ? s.stack : ''} ${s[shown]}`} ref={root} data-view={view} onClick={onEmpty}>
      <div className={`${b.shade} ${b.studio}`} />
      {!(shown === 'bare') && (
        <nav className={b.tabs} aria-label={t('deliveries.questions')} data-tour="deliveries-tabs">
          <button type="button" aria-current={view === 'arrive' ? 'page' : undefined} onClick={() => view !== 'arrive' && go({ view: 'arrive', at: null })}>{t('deliveries.tabs.arrive')}</button>
          <button type="button" aria-current={view === 'log' ? 'page' : undefined} onClick={() => { if (view !== 'log') { setOpen(null); go({ view: 'log', only: 'all', to: '' }) } }}>{t('deliveries.tabs.log')}</button>
        </nav>
      )}
      {!read && !broken && <p className={s.loading} role="status">{t('deliveries.loading')}</p>}

      {view === 'arrive' && plate && (
        <section className={s.desk} ref={desk} data-tour="deliveries-answer">
          <div className={s.strap}>
            <span className={s.tag}>{plate.tag}</span>
            {plate.picked && <button type="button" className={s.back} onClick={release}>{t('deliveries.all')}</button>}
          </div>
          <div className={s.head}><h1 tabIndex={-1} aria-live="polite">{plate.title}</h1></div>
          <div className={s.more}>
            {plate.lines.length > 0 && <p>{plate.lines.map(line => <span key={line}>{line}</span>)}</p>}
            <Acts actions={plate.actions} busy={!!busy} onAct={act} />
          </div>
        </section>
      )}
      {view === 'arrive' && board && !bare && (
        <Lines
          stack={stack} slim={slim} board={board} now={now} at={at} lead={lead} top={top} room={room} turn={turn}
          onPick={pick} onTurn={() => setTurn(n => n + 1)}
          answer={answer && (
            <div className={s.ans}>
              <h2 tabIndex={-1}>{answer.title}</h2>
              {answer.lines.length > 0 && <p>{answer.lines.map(line => <span key={line}>{line}</span>)}</p>}
              <Acts actions={answer.actions} busy={!!busy} onAct={act} />
            </div>
          )}
        />
      )}
      {view === 'log' && read && (
        <Sent
          title={title} rows={rows} places={read.places} now={now} only={only} to={to} open={open} did={did} busy={busy}
          more={!!list.hasNextPage} fetching={list.isFetchingNextPage} loading={list.isLoading} sure={old}
          onOnly={key => { setOpen(null); go({ only: key }, true) }}
          onTo={id => { setOpen(null); go({ to: id }, true) }}
          onOpen={id => { setDid(null); setOpen(was => (was === id ? null : id)) }}
          onResend={resend} onMore={() => list.fetchNextPage()} onOld={onOld}
        />
      )}

      <Foot now={clock}>
        {shown === 'pic' && marks.gap && <span className={s.key}><svg width="44" height="18" aria-hidden="true"><path d="M0 12H15M31 12H44" stroke="currentColor" strokeWidth="1.3" /></svg>{t('deliveries.key.gap')}</span>}
        {shown === 'pic' && marks.miss && <span className={s.key}><svg width="10" height="18" aria-hidden="true"><path d="M5 1v16" className={s.miss} /></svg>{t('deliveries.key.miss')}</span>}
        {shown === 'pic' && marks.cut && <span className={s.key}><svg width="10" height="18" aria-hidden="true"><path d="M5 1v16" className={`${s.miss} ${s.dim}`} /></svg>{t('deliveries.key.cut')}</span>}
      </Foot>
      <p className={s.sr} role="status">{said}</p>
    </div>
  )
}
