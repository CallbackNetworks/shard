import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { getShareData } from '../api/client'
import { qk } from '../api/queryKeys'

import ShareHero from '../components/share/ShareHero'
import ShareScrollNav, { SECTIONS } from '../components/share/ShareScrollNav'
import ShareProjectCard from '../components/share/ShareProjectCard'
import ShareDecisions from '../components/share/ShareDecisions'
import ShareDecisionLog from '../components/share/ShareDecisionLog'
import ShareMap, { hasMap, ShareTerrain } from '../components/share/ShareMap'
import ShareActivityFeed, { publicActivity } from '../components/share/ShareActivityFeed'
import SharePinGate from '../components/share/SharePinGate'
import ShareChatWidget from '../components/share/ShareChatWidget'
import ShareFooter from '../components/share/ShareFooter'
import ShareMarquee from '../components/share/ShareMarquee'
import ShareNow from '../components/share/ShareNow'
import ShareAnalytics, { hasAnalytics } from '../components/share/ShareAnalytics'
import ShareSection from '../components/share/ShareSection'
import useBreakpoint from '../components/share/useBreakpoint'
import EmptyState from '../components/shared/EmptyState'
import { ShareLangProvider, useShareT } from '../components/share/shareLang'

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
  const [allDecisions, setAllDecisions] = useState(false)
  // What the right of the one screen is showing: the work (terrain) or why it is shaped
  // the way it is (the decisions, to read).
  const [picture, setPicture] = useState('terrain')
  // One side panel at a time: a project (from a summit) or a section (from a door).
  // Whatever opened the side panel gets focus back when it closes; otherwise the
  // keyboard is left on <body>, at the top of the page (WCAG 2.4.3).
  const opener = useRef(null)
  const remember = () => { if (!peek && !panel) opener.current = document.activeElement }
  const openProject = id => { remember(); setPanel(null); setPeek(id) }
  // A drawer opened from a door puts the decisions picture back to the map, so only
  // one door is ever pressed. Reading every decision opens over the decisions it came
  // from, which is where that reader still is.
  const openPanel = key => {
    remember()
    setPeek(null)
    if (key !== 'decisions') setPicture('terrain')
    setPanel(p => (p === key ? null : key))
  }
  const closeSide = () => {
    setPeek(null); setPanel(null)
    const back = opener.current
    opener.current = null
    if (back?.isConnected) setTimeout(() => back.focus?.(), 0)
  }
  useEffect(() => {
    if (!peek && !panel) return undefined
    const onKey = e => { if (e.key === 'Escape') closeSide() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [peek, panel])
  // Tall enough to hold the whole first screen without clipping the terrain.
  const [tall, setTall] = useState(() => window.innerHeight >= 740)
  useEffect(() => {
    const onResize = () => setTall(window.innerHeight >= 740)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const stage = bp === 'desktop' && window.innerWidth >= 1100 && tall

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(id)
  }, [])

  const { data, isLoading, isError } = useQuery({
    queryKey: qk.share(token),
    queryFn: () => getShareData(token),
    refetchInterval: pinData ? false : 30000,
    retry: false,
  })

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
        ([entry]) => {
          if (entry.isIntersecting) setActiveSection(s.key)
        },
        { rootMargin: '-30% 0px -60% 0px' }
      )
      obs.observe(el)
      observers.push(obs)
    })
    return () => observers.forEach(o => o.disconnect())
  }, [data, pinData])

  // Check if PIN required
  const requiresPin = data?.meta?.requires_pin === true && !pinData

  // Use pinData if available (from PIN verification), otherwise use fetched data
  const effectiveData = pinData || data

  const identity = effectiveData?.identity || null
  const projects = (effectiveData?.projects || []).filter(p => p.status === 'active')
  const summary = effectiveData?.summary || {
    total_projects: 0, total_tasks: 0, done_tasks: 0,
    overdue_tasks: 0, overall_progress: 0, total_decisions: 0, accepted_decisions: 0,
  }
  const recentActivity = effectiveData?.recent_activity || []
  const analytics = effectiveData?.analytics
  const meta = effectiveData?.meta || {}
  const color = identity?.color || 'var(--kt-hit, #f5f6f7)'
  // A nav entry whose section is not rendered is a button that does nothing when clicked,
  // so each entry follows the condition its section applies.
  const hasGraph = hasMap(projects)
  const peekProject = projects.find(p => p.id === peek) || null
  const navSections = SECTIONS.filter(s => {
    if (s.key === 'decisions') return summary.total_decisions > 0
    if (s.key === 'graph') return hasGraph
    if (s.key === 'analytics') return hasAnalytics(analytics)
    return true
  })

  // Error state
  if (isError) {
    return (
      <div className="kt-share-page kt-share-center" lang={lang}>
        <ShareMarquee />
        <div className="kt-share-empty-block">
          <div className="kt-share-kicker">
            {t('share.notFound')}
          </div>
          <div className="kt-share-muted">{t('share.notFoundHint')}</div>
        </div>
      </div>
    )
  }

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

  // Loading state
  if (isLoading && !effectiveData) {
    return (
      <div className="kt-share-page kt-share-center" lang={lang}>
        <ShareMarquee />
        <div className="kt-share-loading">{t('share.loading')}</div>
      </div>
    )
  }

  const guestNotes = meta.guest_notes_enabled === true
  const map = hasGraph && (
    // The map is the page's picture: the terrain is the overview and a summit opens
    // that project (ADR-0163, ADR-0165). It keeps the section id the nav scrolls to.
    <div id="share-section-graph">
      <ShareMap payload={effectiveData} projects={projects} analytics={analytics} bp={bp} color={color} frameless onPeek={openProject} />
    </div>
  )
  // Each section's body, once: the scrolling page lays them out one under another, the
  // single screen opens them one at a time in a panel.
  const bodies = {
    analytics: hasAnalytics(analytics) && {
      title: t('share.section.analytics'), blurb: t('share.section.analyticsBlurb'),
      body: <ShareAnalytics analytics={analytics} bp={bp} />,
    },
    projects: {
      title: t('share.section.projects'), count: projects.length, blurb: t('share.section.projectsBlurb'),
      body: (
        <>
          {projects.length === 0 && <EmptyState message={t('share.noActiveProjects')} />}
          {/* The terrain reads the projects down to their tasks; a summit opens that card. */}
          <ShareTerrain projects={projects} analytics={analytics} bp={bp} onOpen={openProject} />
          <div className="kt-share-projects">
            {projects.map((p, i) => (
              <ShareProjectCard key={p.id} project={p} index={i} bp={bp} token={token} guestNotesEnabled={guestNotes} />
            ))}
          </div>
        </>
      ),
    },
    decisions: summary.total_decisions > 0 && {
      title: t('share.section.decisions'), count: summary.total_decisions, blurb: t('share.section.decisionsBlurb'),
      body: <ShareDecisions projects={projects} />,
      // On the scrolling page the section opens on what to read, and the full list —
      // every record, the relation graph — is folded under it.
      page: (
        <>
          <ShareDecisionLog projects={projects} bare listOpen={allDecisions} onList={() => setAllDecisions(v => !v)} />
          {allDecisions && <ShareDecisions projects={projects} />}
        </>
      ),
    },
    activity: publicActivity(recentActivity).length > 0 && {
      title: t('share.section.activity'), blurb: t('share.section.activityBlurb'),
      body: <ShareActivityFeed activity={recentActivity} projects={projects} />,
    },
  }
  const order = ['analytics', 'projects', 'decisions', 'activity'].filter(k => bodies[k])
  const opened = panel && bodies[panel]

  const side = (peekProject || opened) && (
    // Outside the shell on purpose: it is `position: fixed`, and the shell is the
    // element the page's reveal transitions run on.
    <aside
      className={peekProject ? 'kt-share-peek' : 'kt-share-peek is-wide'}
      role="dialog"
      aria-label={peekProject ? peekProject.name : opened.title}
    >
      <button type="button" className="kt-share-peek-close" onClick={closeSide} autoFocus>
        {t('share.close')}
      </button>
      {peekProject ? (
        <ShareProjectCard key={peekProject.id} project={peekProject} index={0} bp="mobile" token={token} guestNotesEnabled={guestNotes} defaultOpen />
      ) : (
        <ShareSection id={panel} title={opened.title} count={opened.count} blurb={opened.blurb}>
          {panel === 'projects' && <ShareNow projects={projects} />}
          {opened.body}
        </ShareSection>
      )}
    </aside>
  )

  // One screen, nothing to scroll: the name, where things stand, and the terrain. The
  // rest of the page is a row of doors along the bottom edge, each opening a panel.
  // Only where there is room for it — a phone or a short window gets the page below.
  if (stage) {
    return (
      <div className="kt-share-page is-stage" lang={lang} style={{ '--share-accent': color }}>
        <ShareMarquee activity={recentActivity} />
        <div className="kt-share-shell">
          <ShareHero
            identity={identity}
            summary={summary}
            now={now}
            picture={picture === 'decisions' && bodies.decisions ? (
              <ShareDecisionLog
                projects={projects}
                onBack={() => setPicture('terrain')}
                onList={() => openPanel('decisions')}
              />
            ) : map}
            plain={picture === 'decisions' && !!bodies.decisions}
            // Projects and Decisions are opened from their own figures; the row beside
            // them holds only the sections that have no figure to stand on.
            doors={{
              pressed: picture === 'decisions' ? 'decisions' : panel,
              projects: () => openPanel('projects'),
              decisions: bodies.decisions && (() => { closeSide(); setPicture(p => (p === 'decisions' ? 'terrain' : 'decisions')) }),
            }}
            footer={order.filter(k => k !== 'projects' && k !== 'decisions').map(k => (
              <button key={k} type="button" aria-pressed={panel === k} onClick={() => openPanel(k)}>
                {bodies[k].title}<i aria-hidden="true">→</i>
              </button>
            ))}
          />
        </div>
        {side}
        <ShareChatWidget token={token} open={askOpen} onOpenChange={setAskOpen} />
      </div>
    )
  }

  return (
    <div className="kt-share-page" lang={lang} style={{ '--share-accent': color }}>
      <ShareMarquee activity={recentActivity} />
      <div className="kt-share-shell">

        {/* Section: Overview */}
        <div id="share-section-overview">
          <ShareHero identity={identity} summary={summary} now={now} picture={map} />

          {/* What is moving right now, drawn: per-project status and the work in progress. */}
          <ShareNow projects={projects} />
        </div>

        {/* Scroll navigation */}
        <ShareScrollNav
          activeSection={activeSection}
          activeAction={askOpen ? 'ask' : null}
          color={color}
          sections={navSections}
          onAction={() => setAskOpen(true)}
        />

        {order.map(k => (
          <ShareSection key={k} id={k} title={bodies[k].title} count={bodies[k].count} blurb={bodies[k].blurb}>
            {bodies[k].page ?? bodies[k].body}
          </ShareSection>
        ))}

        {/* Footer */}
        <ShareFooter generatedAt={meta.generated_at} />
      </div>

      {side}
      {/* Ask (ADR-0098) docks rather than sitting in the flow (ADR-0157). */}
      <ShareChatWidget token={token} open={askOpen} onOpenChange={setAskOpen} />
    </div>
  )
}
