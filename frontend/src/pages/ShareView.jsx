import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { getShareChanges, getShareData } from '../api/client'
import { qk } from '../api/queryKeys'

import GateScene from '../components/GateScene'
import ShareScene from '../components/share/ShareScene'
import ShareScrollNav, { SECTIONS, scrollToSection } from '../components/share/ShareScrollNav'
import ShareWork from '../components/share/ShareWork'
import ShareDecisions from '../components/share/ShareDecisions'
import ShareStructure, { readStructure } from '../components/share/ShareStructure'
import ShareChanges from '../components/share/ShareChanges'
import SharePinGate from '../components/share/SharePinGate'
import ShareChatWidget from '../components/share/ShareChatWidget'
import ShareFooter from '../components/share/ShareFooter'
import ShareAnalytics, { hasAnalytics } from '../components/share/ShareAnalytics'
import ShareSection from '../components/share/ShareSection'
import { stillNow } from '../hooks/useStillMotion'
import useBreakpoint from '../components/share/useBreakpoint'
import { writtenDay } from '../utils/readerDay'
import { ShareLangProvider, ShareLangSwitch, useShareT } from '../components/share/shareLang'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// One public share page for every shareable node (ADR-0071, ADR-0073): the data
// endpoint dispatches on the token's node type, so this page needs no scope. It reads
// in the visitor's language, not the owner's (ADR-0172).
export default function ShareView() {
  return (
    <ShareLangProvider>
      <SharePage />
    </ShareLangProvider>
  )
}

function SharePage() {
  const { t, lang } = useShareT()
  const { token } = useParams()
  const bp = useBreakpoint()
  const [now, setNow] = useState(new Date())
  const [activeSection, setActiveSection] = useState('overview')
  const [pinData, setPinData] = useState(null) // data from PIN verification
  const [askOpen, setAskOpen] = useState(false)
  const [peek, setPeek] = useState(null)
  const [panel, setPanel] = useState(null)
  const [openChanges, setOpenChanges] = useState(() => new Set())
  // A day read in Analytics that the reader asks Activity for.
  const [aim, setAim] = useState(null)
  // And the one they go back to Analytics from.
  const [back, setBack] = useState(null)
  const cameBack = useCallback(() => setBack(null), [])
  // One side panel at a time: a project (from a summit) or a section (from a door).
  // Whatever opened the side panel gets focus back when it closes; otherwise the
  // keyboard is left on <body>, at the top of the page (WCAG 2.4.3).
  const opener = useRef(null)
  const remember = () => { if (!peek && !panel) opener.current = document.activeElement }
  const openProject = id => { remember(); setPanel(null); setPeek(id) }
  const openPanel = key => {
    remember()
    setPeek(null)
    setAim(null)
    setPanel(p => (p === key ? null : key))
  }
  const closeSide = () => {
    setPeek(null); setPanel(null)
    const back = opener.current
    opener.current = null
    if (back?.isConnected) setTimeout(() => back.focus?.(), 0)
  }
  // The side panel while it is open, and how much of the picture it stands over.
  const sheet = useRef(null)
  const [cover, setCover] = useState(0)
  const measure = () => setCover(sheet.current ? Math.max(0, window.innerWidth - sheet.current.getBoundingClientRect().left) : 0)
  useEffect(() => {
    if (!peek && !panel) return undefined
    const onKey = e => {
      // Ask, opened over the panel, closes first and by itself; so does a chart being read.
      if (e.key === 'Escape') return askOpen || e.defaultPrevented ? undefined : closeSide()
      if (e.key !== 'Tab') return undefined
      // The keyboard stays in the panel and on Ask beside it: the rest of the page is
      // under the panel or behind it.
      const stops = [...document.querySelectorAll('.kt-share-peek, [data-ask-box]')]
        .flatMap(el => [...(el.matches(FOCUSABLE) ? [el] : []), ...el.querySelectorAll(FOCUSABLE)])
        .filter(el => el.getClientRects().length)
      if (!stops.length) return undefined
      const on = document.activeElement, i = stops.indexOf(on), last = stops.length - 1
      // On a heading the reader was brought to, which is no stop: the next one is the browser's to find.
      const way = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
      if (i < 0 && on.closest('.kt-share-peek') && stops.some(el => on.compareDocumentPosition(el) & way)) return undefined
      if (i >= 0 && !(e.shiftKey ? i === 0 : i === last)) return undefined
      e.preventDefault()
      return stops[e.shiftKey ? last : 0].focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [peek, panel, askOpen])
  // Wide and tall enough to hold the whole first screen without clipping the terrain.
  const roomy = () => window.innerWidth >= 1100 && window.innerHeight >= 740
  const [stage, setStage] = useState(roomy)
  useEffect(() => {
    const onResize = () => {
      setStage(roomy())
      measure()
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  // A section is in the page once the single screen is gone, so its panel closes and
  // the page and the keyboard go to that section.
  useEffect(() => {
    if (stage || !panel) return
    setPanel(null)
    const was = panel
    opener.current = null
    if (was === 'activity' && aim) return setAim({ day: aim.day, going: 'auto' })
    // The reader stays at what they were reading, now a section of the page, and so does
    // the keyboard: its door is far up the page from there.
    setTimeout(() => {
      const el = document.getElementById(`share-section-${was}`)
      el?.focus?.({ preventScroll: true })
      el?.scrollIntoView?.({ block: 'start' })
    }, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of layout closes it
  }, [stage])
  useLayoutEffect(measure, [peek, panel, stage])

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(id)
  }, [])

  const { data, isLoading, error, errorUpdateCount, refetch } = useQuery({
    queryKey: qk.share(token),
    queryFn: () => getShareData(token),
    // A link that never opened is not asked about again every half minute.
    refetchInterval: query => (pinData || (!query.state.data && query.state.errorUpdateCount > 0) ? false : 30000),
    retry: false,
  })

  // How far back Activity's list was asked to go, and the list that goes there: the page's
  // own holds the newest of it.
  const [backTo, setBackTo] = useState(null)
  const client = useQueryClient()
  const older = to => ({ queryKey: qk.shareChanges(token, to), queryFn: () => getShareChanges(token, to), retry: false })
  const { data: earlier } = useQuery({
    ...older(backTo),
    enabled: backTo != null,
    refetchInterval: pinData ? false : 30000,
    placeholderData: keepPreviousData,
  })
  const goBack = async to => {
    try {
      const got = await client.fetchQuery(older(to))
      // Never nearer again: an answer can come after that of a later, longer request.
      setBackTo(was => (was && was < to ? was : to))
      return got
    } catch (refusal) {
      // The PIN was given too long ago: the page asks for it again.
      if (refusal.response?.status === 403) {
        setPinData(null)
        refetch()
      }
      throw refusal
    }
  }

  // Section tracking via IntersectionObserver.
  //
  // Keyed on the payload, not on mount: the first render is the loading state, so at mount
  // none of the `share-section-*` elements exist and every `getElementById` below missed.
  // No section was ever observed and the nav's highlight never left "overview".
  useEffect(() => {
    const observers = []
    SECTIONS.forEach(s => {
      const el = document.getElementById(`share-section-${s.key}`)
      if (!el) return
      const obs = new IntersectionObserver(
        // The last entry is how it stands now: two can arrive at once, when the page
        // lays itself out anew and is scrolled before the first has been delivered.
        entries => {
          if (entries[entries.length - 1].isIntersecting) setActiveSection(s.key)
        },
        { rootMargin: '-30% 0px -60% 0px' }
      )
      obs.observe(el)
      observers.push(obs)
    })
    return () => observers.forEach(o => o.disconnect())
    // ...and on the layout: the sections are only in the page once the single screen is left.
  }, [data, pinData, stage])

  // Check if PIN required
  const requiresPin = data?.meta?.requires_pin === true && !pinData

  // Use pinData if available (from PIN verification), otherwise use fetched data
  const effectiveData = pinData || data

  const identity = effectiveData?.identity || null
  // The same list while the data is the same, so the scene is not handed a new land and
  // new labels on every render.
  const projects = useMemo(() => (effectiveData?.projects || []).filter(p => p.status === 'active'), [effectiveData])
  const summary = effectiveData?.summary || {
    total_projects: 0, total_tasks: 0, done_tasks: 0,
    overdue_tasks: 0, overall_progress: 0, total_decisions: 0, accepted_decisions: 0,
  }
  const changes = earlier || effectiveData?.changes
  const analytics = effectiveData?.analytics
  const meta = effectiveData?.meta || {}
  const color = identity?.color || 'var(--kt-hit, #f5f6f7)'
  // A nav entry whose section is not rendered is a button that does nothing when clicked,
  // so each entry follows the condition its section applies.
  // Late is a matter of days, so the structure is read again when the day or the data changes.
  const day = now.toDateString()
  const structure = useMemo(() => readStructure(effectiveData, new Date(day)), [effectiveData, day])
  const hasGraph = structure.views.length > 0
  const peekProject = projects.find(p => p.id === peek) || null
  const navSections = SECTIONS.filter(s => {
    if (s.key === 'decisions') return summary.total_decisions > 0
    if (s.key === 'graph') return hasGraph
    if (s.key === 'analytics') return hasAnalytics(analytics)
    if (s.key === 'activity') return changes?.events.length > 0
    return true
  })

  // Asking again puts a failed query back to "pending", so the count is what remembers
  // that it failed. Once the page is up, only the server turning the link down takes it
  // away: a dropped connection or a restart leaves what is already on screen.
  const refused = error?.response?.status >= 400 && error.response.status < 500
  if (data ? refused : errorUpdateCount > 0) return <GateScene lang={lang} title={t('share.notFound')} hint={t('share.notFoundHint')} corner={<ShareLangSwitch />} />

  // PIN gate
  if (requiresPin) {
    return (
      <SharePinGate
        identity={data?.identity}
        token={token}
        onVerified={(verifiedData) => setPinData(verifiedData)}
      />
    )
  }

  // The land is the page's own ground, so waiting for the data is only the word.
  if (isLoading && !effectiveData) return <div className="kt-share-page kt-share-wait" lang={lang} role="status">{t('share.loading')}</div>

  const guestNotes = meta.guest_notes_enabled === true
  // The last day of a list that was cut may not be all there.
  const reach = async day => {
    const to = writtenDay(day)
    if (changes.cut && to <= changes.events.at(-1).day) await goBack(to)
  }
  const toDay = day => {
    // A panel opens at the day; the page goes there from where the reader was.
    setAim({ day, going: stage || stillNow() ? 'auto' : 'smooth' })
    if (stage) setPanel('activity')
  }
  const toStrip = day => {
    setAim(null)
    setBack({ day, going: stage || stillNow() ? 'auto' : 'smooth' })
    if (stage) setPanel('analytics')
  }
  // Each section's body, once: the scrolling page lays them out one under another, the
  // single screen opens them one at a time in a panel.
  const bodies = {
    graph: hasGraph && {
      title: t('share.section.structure'),
      body: <ShareStructure read={structure} />,
    },
    analytics: hasAnalytics(analytics) && {
      title: t('share.section.analytics'), blurb: t('share.section.analyticsBlurb'),
      body: <ShareAnalytics analytics={analytics} bp={bp} reach={reach} onDay={toDay} back={back} onBack={cameBack} />,
    },
    decisions: summary.total_decisions > 0 && {
      title: t('share.section.decisions'), count: summary.total_decisions, blurb: t('share.section.decisionsBlurb'),
      body: <ShareDecisions projects={projects} />,
    },
    activity: changes?.events.length > 0 && {
      title: t('share.section.activity'), blurb: t('share.section.activityBlurb'),
      body: <ShareChanges changes={changes} projects={projects} token={token} guestNotesEnabled={guestNotes} opened={openChanges} setOpened={setOpenChanges} aim={aim} setAim={setAim} onBack={toStrip} onEarlier={goBack} />,
    },
  }
  const order = ['decisions', 'graph', 'analytics', 'activity'].filter(k => bodies[k])
  const opened = panel && bodies[panel]

  const side = (peekProject || opened) && (
    // Outside the shell on purpose: it is `position: fixed`, and the shell is the
    // element the page's reveal transitions run on.
    <aside
      ref={sheet}
      className={peekProject || panel === 'graph' ? 'kt-share-peek' : 'kt-share-peek is-wide'}
      role="dialog"
      aria-label={peekProject ? peekProject.name : opened.title}
    >
      {/* A strip that stays at the top as the panel scrolls: Close is on it, Ask is over
          it, and nothing of the panel passes behind either word. */}
      <div className="kt-share-peek-top">
        <button type="button" className="kt-share-peek-close" onClick={closeSide} autoFocus>
          {t('share.close')}
        </button>
      </div>
      {peekProject ? (
        <ShareWork key={peekProject.id} project={peekProject} token={token} guestNotesEnabled={guestNotes} />
      ) : (
        <ShareSection id={panel} title={opened.title} count={opened.count} blurb={opened.blurb}>
          {opened.body}
        </ShareSection>
      )}
    </aside>
  )

  const alone = projects.length === 1 ? projects[0] : null
  const go = key => () => (stage ? openPanel(key) : scrollToSection(key))
  const doors = [
    // A share of one project has no mountain to choose between, so its work is a door.
    alone && alone.tasks?.length > 0 && {
      key: 'tasks', label: t('share.door.tasks'), count: alone.tasks.length, pressed: peek === alone.id, onClick: () => openProject(alone.id),
    },
    ...order.map(key => ({ key, label: bodies[key].title, count: bodies[key].count, pressed: panel === key, onClick: go(key) })),
  ]

  return (
    <div className={`kt-share-page${stage ? ' is-stage' : ''}${side ? ' has-sheet' : ''}`} lang={lang} style={{ '--share-accent': color }}>
      <div id="share-section-overview" role="region" aria-label={t('share.nav.overview')} tabIndex={-1}>
        <ShareScene identity={identity} projects={projects} range={effectiveData?.land} summary={summary} now={now} doors={doors} cover={cover} onProject={openProject} />
      </div>

      {/* One screen, nothing to scroll, where there is room for it: each door opens a
          panel. A phone or a short window gets the sections laid out underneath. */}
      {!stage && (
        <div className="kt-share-shell">
          <ShareScrollNav
            activeSection={activeSection}
            activeAction={askOpen ? 'ask' : null}
            sections={navSections}
            onAction={() => setAskOpen(true)}
          />
          {order.map(k => (
            <ShareSection key={k} id={k} title={bodies[k].title} count={bodies[k].count} blurb={bodies[k].blurb}>
              {bodies[k].body}
            </ShareSection>
          ))}
          <ShareFooter generatedAt={meta.generated_at} />
        </div>
      )}

      {side}
      {/* Ask (ADR-0098) docks rather than sitting in the flow (ADR-0157). */}
      <ShareChatWidget token={token} open={askOpen} onOpenChange={setAskOpen} />
    </div>
  )
}
