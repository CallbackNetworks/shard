import { useState, useEffect } from 'react'
import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { getShareData } from '../api/client'
import { qk } from '../api/queryKeys'

import ShareHero from '../components/share/ShareHero'
import ShareStats from '../components/share/ShareStats'
import ShareScrollNav, { SECTIONS } from '../components/share/ShareScrollNav'
import ShareProjectCard from '../components/share/ShareProjectCard'
import ShareDecisions from '../components/share/ShareDecisions'
import ShareStructureMap from '../components/share/ShareStructureMap'
import ShareActivityFeed from '../components/share/ShareActivityFeed'
import SharePinGate from '../components/share/SharePinGate'
import ShareChatWidget from '../components/share/ShareChatWidget'
import ShareFooter from '../components/share/ShareFooter'
import ShareMarquee from '../components/share/ShareMarquee'
import ShareNow from '../components/share/ShareNow'
import ShareAnalytics, { hasAnalytics } from '../components/share/ShareAnalytics'
import useBreakpoint from '../components/share/useBreakpoint'
import EmptyState from '../components/shared/EmptyState'

// One public share page for every shareable node (ADR-0071, ADR-0073): the data
// endpoint dispatches on the token's node type, so this page needs no scope.
export default function ShareView() {
  const { token } = useParams()
  const bp = useBreakpoint()
  const [now, setNow] = useState(new Date())
  const [activeSection, setActiveSection] = useState('overview')
  const [pinData, setPinData] = useState(null) // data from PIN verification
  const [askOpen, setAskOpen] = useState(false)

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
  // A nav entry whose section is not rendered is a button that does nothing when clicked.
  // The structure section draws itself away when the payload holds no shape worth
  // drawing, so the entry follows the same condition the component applies.
  const hasGraph = projects.length > 0 && (projects.length > 1 || (projects[0]?.tasks?.length || 0) + (projects[0]?.decisions?.length || 0) > 0)
  const navSections = SECTIONS.filter(s => {
    if (s.key === 'decisions') return summary.total_decisions > 0
    if (s.key === 'graph') return hasGraph
    if (s.key === 'analytics') return hasAnalytics(analytics, projects)
    return true
  })

  // Error state
  if (isError) {
    return (
      <div className="kt-share-page kt-share-center">
        <ShareMarquee />
        <div className="kt-share-empty-block">
          <div className="kt-share-kicker">
              Share link not found
          </div>
          <div className="kt-share-muted">This link may have been revoked, expired, or is invalid.</div>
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
      <div className="kt-share-page kt-share-center">
        <ShareMarquee />
        <div className="kt-share-loading">Loading...</div>
      </div>
    )
  }

  return (
    <div className="kt-share-page" style={{ '--share-accent': color }}>
      <ShareMarquee activity={recentActivity} />
      <div className="kt-share-shell">

        {/* Section: Overview */}
        <div id="share-section-overview">
          {/* Hero */}
          <ShareHero identity={identity} summary={summary} now={now} bp={bp} />

          {/* Global progress bar */}
          <div className="kt-share-global-progress" aria-label={`Overall progress ${Math.round(summary.overall_progress)}%`}>
            <span style={{ width: `${Math.round(summary.overall_progress)}%` }} />
          </div>

          {/* Summary stats */}
          <ShareStats summary={summary} color={color} bp={bp} />

          {/* What is moving right now, drawn: per-project status, the work in
              progress, and how busy the last two weeks were. */}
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

        {/* Section: Analytics — the analytics page's charts, scoped to this share */}
        {hasAnalytics(analytics, projects) && (
          <div id="share-section-analytics" style={{ paddingTop: 8 }}>
            <ShareAnalytics analytics={analytics} projects={projects} bp={bp} />
          </div>
        )}

        {/* Section: Projects */}
        <div id="share-section-projects" style={{ paddingTop: 8 }}>
          {projects.length === 0 && (
            <EmptyState message="No active projects" />
          )}
          {projects.map((p, i) => (
            <ShareProjectCard
              key={p.id}
              project={p}
              index={i}
              bp={bp}
              token={token}
              guestNotesEnabled={meta.guest_notes_enabled === true}
            />
          ))}
        </div>

        {/* Section: Structure (ADR-0157) — the relations the page already carried, drawn */}
        {hasGraph && (
          <div id="share-section-graph" style={{ paddingTop: 24 }}>
            <ShareStructureMap payload={effectiveData} color={color} />
          </div>
        )}

        {/* Section: Decisions (ADR-0120) — the page carried the work and never said why */}
        {summary.total_decisions > 0 && (
          <div id="share-section-decisions" style={{ paddingTop: 24 }}>
            <ShareDecisions projects={projects} />
          </div>
        )}

        {/* Section: Activity */}
        <div id="share-section-activity" style={{ paddingTop: 24 }}>
          <ShareActivityFeed activity={recentActivity} projects={projects} />
        </div>

        {/* Footer */}
        <ShareFooter generatedAt={meta.generated_at} />
      </div>

      {/* Ask (ADR-0098) docks rather than sitting in the flow (ADR-0157). Outside the
          shell on purpose: it is `position: fixed`, and the shell is the element the
          page's reveal transitions run on. */}
      <ShareChatWidget token={token} open={askOpen} onOpenChange={setAskOpen} />
    </div>
  )
}
