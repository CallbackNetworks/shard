import { useState, useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { DndContext, PointerSensor, useSensor, useSensors, closestCenter } from '@dnd-kit/core'
import { Plus, FolderOpen, Archive, User, Activity, BarChart2, TrendingUp, Shield, ListChecks, GitCompare, Settings, Eye, EyeOff, Crosshair, ChevronDown, ChevronRight } from 'lucide-react'
import { getProjects, createProject, deleteProject, getActivity, getIdentityHubStats, getGoals, getDecisions, getPreference, setPreference, getAncestry } from '../api/client'
import { qk } from '../api/queryKeys'
import AgentTasksPanel from '../components/AgentTasksPanel'
import IdentityChartsView from '../components/IdentityChartsView'
import { ViewProgress, ViewHealth, ViewTasks, ViewCompare, getPinnedIds, togglePin } from '../components/OverviewViews'
import ProjectCard from '../components/dashboard/ProjectCard'
import ActivityFeed from '../components/dashboard/ActivityFeed'
import { NextUp, OpsSidebar } from '../components/dashboard/CommandPanels'
import StatCards from '../components/dashboard/StatCards'
import DueSoonPanel from '../components/dashboard/DueSoonPanel'
import MyWorkSection from '../components/dashboard/MyWorkSection'
import OnboardingChecklist from '../components/onboarding/OnboardingChecklist'
import WidgetColumn from '../components/dashboard/WidgetColumn'
import { BRAND, DARK } from '../constants/theme'
import { useIdentityFocus } from '../context/IdentityFocusContext'
import { deriveCommandCenter, completionsByDay } from '../utils/commandCenter'
import { groupProjectsByOwner } from '../utils/projectGroups'
import { nodeHref, taskHref } from '../utils/nodeHref'
import { useNodeTypeMap } from '../hooks/useNodeTypeMap'
import { DEFAULT_WIDGET_ORDER, normalizeWidgetOrder, reorderWidgets } from '../utils/widgetLayout'
import { useUiPrefs } from '../utils/uiPrefs'
import useBreakpoint from '../hooks/useBreakpoint'
import s from './Dashboard.module.css'

// Which `?only=` value shows which heading. Kept beside the tab that reads it
// rather than inside ViewTasks: the view filters, the page explains.
const SLICE_LABEL_KEY = {
  overdue: 'dashboard.sliceOverdue',
  active: 'dashboard.sliceActive',
  failed: 'dashboard.sliceFailed',
  in_progress: 'dashboard.sliceInProgress',
  done: 'dashboard.sliceDone',
  due_week: 'dashboard.sliceDueWeek',
  done_today: 'dashboard.sliceDoneToday',
}

// Above this many projects, owner groups on the Projects tab start closed — the
// same threshold, for the same reason, as the decisions page (ADR-0126): the
// largest group is exactly the one whose cards would otherwise fill the screen.
const GROUP_AUTO_EXPAND_LIMIT = 24

// The project grid is not a widget any more (ADR-0173): it is the Projects tab,
// so hiding it is choosing another tab rather than a toggle here.
const DEFAULT_WIDGETS = { 'stat-cards': true, 'next-up': true, 'agent-tasks': true, 'due-soon': true, 'ops-sidebar': true }
const WIDGET_CONFIG_IDS = ['stat-cards', 'next-up', 'due-soon', 'agent-tasks', 'ops-sidebar']

export default function Dashboard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const bp = useBreakpoint()
  const isMobile = bp === 'mobile'
  const qc = useQueryClient()
  const typeByKey = useNodeTypeMap()
  useUiPrefs() // re-render on list-density / timestamp preference changes
  const { focusTarget, filterProjects, clearFocus } = useIdentityFocus()
  const { data: allProjects = [], isLoading } = useQuery({ queryKey: qk.projects(), queryFn: getProjects })
  const projects = filterProjects(allProjects)
  const { data: activities = [] } = useQuery({
    queryKey: qk.activity(),
    queryFn: () => getActivity({ limit: 50 }),
    staleTime: 10000,
  })
  const { data: goals = [] } = useQuery({
    queryKey: qk.goals('command-center'),
    queryFn: () => getGoals(),
    staleTime: 30000,
  })
  const { data: decisions = [] } = useQuery({
    queryKey: qk.decisions('command-center'),
    queryFn: () => getDecisions(),
    staleTime: 30000,
  })
  const { data: hubStats } = useQuery({
    queryKey: qk.identityHubStats(),
    queryFn: getIdentityHubStats,
    staleTime: 60000,
  })
  const { data: savedWidgets } = useQuery({
    queryKey: qk.preference('dashboard-widgets'),
    queryFn: () => getPreference('dashboard-widgets'),
    staleTime: 60000,
  })
  const [widgetVis, setWidgetVis] = useState(DEFAULT_WIDGETS)
  const [showWidgetConfig, setShowWidgetConfig] = useState(false)
  useEffect(() => {
    if (savedWidgets?.value) setWidgetVis({ ...DEFAULT_WIDGETS, ...savedWidgets.value })
  }, [savedWidgets])
  const toggleWidget = useCallback((id) => {
    setWidgetVis(prev => {
      const next = { ...prev, [id]: !prev[id] }
      setPreference('dashboard-widgets', next).catch(() => {})
      return next
    })
  }, [])
  const w = (id) => widgetVis[id] !== false

  const { data: savedWidgetOrder } = useQuery({
    queryKey: qk.preference('dashboard-widget-order'),
    queryFn: () => getPreference('dashboard-widget-order'),
    staleTime: 60000,
  })
  const [widgetOrder, setWidgetOrder] = useState(DEFAULT_WIDGET_ORDER)
  // Guarded like the visibility effect above, and for a sharper reason than symmetry:
  // unguarded, this runs on every identity change of the query result and always sets
  // a freshly-built object, so any consumer that hands back a new reference per render
  // turns it into a render loop. React Query's structural sharing usually hides that;
  // the page's own test mock does not, and the loop spun at 100% CPU until it was
  // killed. Absent value means "no saved order" — the default is already in state.
  useEffect(() => {
    if (savedWidgetOrder?.value) setWidgetOrder(normalizeWidgetOrder(savedWidgetOrder.value))
  }, [savedWidgetOrder])
  const widgetSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const handleWidgetDragEnd = useCallback((event) => {
    const { active, over } = event
    setWidgetOrder(prev => {
      const next = reorderWidgets(prev, active.id, over?.id)
      if (next !== prev) setPreference('dashboard-widget-order', next).catch(() => {})
      return next
    })
  }, [])
  const [chartIdentityId, setChartIdentityId] = useState(null)
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [showForm, setShowForm] = useState(false)
  // `?new=project` is how the global `n` shortcut asks for the create form.
  // Consumed once, then stripped so a reload or Back does not reopen it.
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    if (searchParams.get('new') !== 'project') return
    setShowForm(true)
    const next = new URLSearchParams(searchParams)
    next.delete('new')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])
  /* Which tab you are on and which slice of work you asked for is where you are,
     not private component state — the same rule ProjectDetail already follows
     (ADR-0083), applied here because ADR-0147 needs it: a stat card saying "12
     overdue" can only be a link to the overdue work if "the tasks tab, narrowed
     to overdue" is a URL. It also means a bookmark, a tour step and the Back
     button all land on the tab they were pointed at. */
  const filter = searchParams.get('scope') || 'active'
  // `now` is the default tab: what to do next. The grid of every project used to be
  // the bottom two-thirds of it, under a tab named "Projects" that was really the
  // whole command center (ADR-0173).
  const tab = searchParams.get('tab') || 'now'
  const only = searchParams.get('only') || 'all'
  // `all`/`''` are the absence of a setting, so they are dropped rather than
  // written — same convention as the project page, so the URL carries only what
  // is actually set.
  const patchDashParams = useCallback((patch, { replace = true } = {}) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '' || value === 'all') next.delete(key)
        else next.set(key, value)
      }
      return next
    }, { replace })
  }, [setSearchParams])
  // Switching tab is a navigation, so it pushes; narrowing replaces. Changing tab
  // drops `only`: it names a slice of the tasks tab and would otherwise survive
  // onto a tab that does not read it, where nothing shows it is still set.
  const setTab = useCallback((next) => patchDashParams({ tab: next, only: null }, { replace: false }), [patchDashParams])
  const setFilter = useCallback((next) => patchDashParams({ scope: next }), [patchDashParams])
  const [groupOpen, setGroupOpen] = useState({})
  const [pinned, setPinned] = useState(() => getPinnedIds())
  const handleTogglePin = useCallback((projectId) => {
    setPinned(togglePin(projectId))
  }, [])

  const createMut = useMutation({
    mutationFn: () => createProject({ name: name.trim(), description: desc.trim() || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: qk.projects() }); setName(''); setDesc(''); setShowForm(false) },
  })

  const deleteMut = useMutation({
    mutationFn: deleteProject,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.projects() }),
  })

  const active = projects.filter(p => p.status === 'active')
  const archived = projects.filter(p => p.status === 'archived')
  const displayed = filter === 'all' ? projects : filter === 'archived' ? archived : active
  // One request for every card on screen (ADR-0094) — asked per project this would be a
  // request per card, which is how a page ends up not asking at all.
  const { data: ancestry = {} } = useQuery({
    queryKey: qk.ancestry('projects', allProjects.map(p => p.id).join(',')),
    queryFn: () => getAncestry(allProjects.map(p => p.id)),
    enabled: allProjects.length > 0,
    staleTime: 60000,
  })
  const projectGroups = groupProjectsByOwner(displayed, ancestry)
  // A heading that would say the same thing for every card is noise: with one group
  // (or none identified) the grid stays flat, which is also every small instance.
  const showGroups = projectGroups.length > 1
  // Every number on the page comes from this one call, over the projects whose
  // work is live — the same set the tasks tab lists, so each count can be checked
  // by clicking it (ADR-0173).
  const command = deriveCommandCenter(active, activities, goals, decisions)
  const completions = completionsByDay(active)
  const groupsStartClosed = showGroups && displayed.length > GROUP_AUTO_EXPAND_LIMIT

  const widgetLabels = {
    'stat-cards': t('dashboard.widgetStats'),
    'next-up': t('dashboard.nextUp'),
    'agent-tasks': t('dashboard.widgetAgentTasks'),
    'due-soon': t('dashboard.dueThisWeek'),
    'ops-sidebar': t('dashboard.widgetSignalsBriefing'),
  }
  // Only the widgets inside the two-column layout are drag-reorderable; stat-cards
  // (page header, spans full width above the tabs) stays fixed — still hide-able above.
  const widgetsById = {
    'next-up': { label: widgetLabels['next-up'], node: <div data-tour="next-up"><NextUp command={command} /></div> },
    'agent-tasks': { label: widgetLabels['agent-tasks'], node: <AgentTasksPanel /> },
    'due-soon': { label: widgetLabels['due-soon'], node: <DueSoonPanel projects={projects} /> },
    'ops-sidebar': { label: widgetLabels['ops-sidebar'], node: <div data-tour="ops-sidebar"><OpsSidebar command={command} /></div> },
  }

  const projectsSection = (
    <>
      {/* Filter buttons */}
      <div className={s.filterRow}>
        {[
          { key: 'active',   label: t('active'),   icon: <FolderOpen size={11} />, count: active.length },
          { key: 'archived', label: t('archived'), icon: <Archive size={11} />,    count: archived.length },
          { key: 'all',      label: t('all'),      icon: null,                     count: projects.length },
        ].map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`${s.filterBtn} ${filter === f.key ? s.filterBtnActive : s.filterBtnInactive}`}>
            {f.icon}{f.label}
            <span className={s.filterCount}>{f.count}</span>
          </button>
        ))}
      </div>

      {displayed.length === 0 ? (
        <div className={s.emptyState}>
          <FolderOpen size={36} className={s.emptyIcon} />
          <p className={s.emptyTitle}>{focusTarget ? t('focus.empty') : t('dashboard.noProjectsEmpty')}</p>
          <p className={s.emptySubtitle}>{focusTarget ? t('focus.focusedOn', { name: focusTarget.name }) : t('dashboard.createFirstProject')}</p>
        </div>
      ) : (
        projectGroups.map(group => {
          const isOpen = !showGroups || (groupOpen[group.key] ?? !groupsStartClosed)
          return (
          <div key={group.key} className={s.projectGroup}>
            {showGroups && (
              <button
                type="button"
                className={s.groupHeading}
                aria-expanded={isOpen}
                onClick={() => setGroupOpen(prev => ({ ...prev, [group.key]: !isOpen }))}
              >
                {isOpen ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                {group.owner?.color && (
                  <span className={s.groupDot} style={{ background: group.owner.color }} />
                )}
                {group.above.length > 0 && (
                  <span className={s.groupAbove}>{group.above.map(a => a.title).join(' › ')} ›</span>
                )}
                <span className={s.groupName}>{group.owner?.title || t('dashboard.unowned')}</span>
                <span className={s.groupCount}>{group.projects.length}</span>
                <span className={s.groupLine} />
              </button>
            )}
            {isOpen && (
            <div className={`${s.projectGrid} ${isMobile ? s.projectGridMobile : s.projectGridDesktop}`}>
              {group.projects.map((p, i) => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  owners={ancestry[p.id]?.owners || []}
                  // Under a heading that already names the owner, the chip on every
                  // card says it again (ADR-0173); flat, the card is the only place.
                  showOwners={!showGroups}
                  index={i}
                  onDelete={id => deleteMut.mutate(id)}
                />
              ))}
            </div>
            )}
          </div>
          )
        })
      )}
    </>
  )

  // Time-of-day greeting
  const hour = new Date().getHours()
  const greeting = hour < 12
    ? t('dashboard.goodMorning')
    : hour < 18
    ? t('dashboard.goodAfternoon')
    : t('dashboard.goodEvening')


  return (
    <div className={s.dashboardRoot}>
      {/* Header */}
      <div className={s.header}>
        <div className={s.headerContent}>
          <div className={s.headerGreeting}>{greeting}</div>
          <h1 className={s.headerTitle}>{t('dashboard.title')}</h1>
          <div className={s.headerStats}>
            {/* "62 active" beside a "124 active" in the hero read as one word for two
                things (ADR-0173); the noun is part of the number now. */}
            <span className={s.headerStatsActive}>{t('dashboard.activeProjects', { count: active.length })}</span>
            {archived.length > 0 && <> · {t('dashboard.archivedProjects', { count: archived.length })}</>}
            {focusTarget && (
              <button
                onClick={clearFocus}
                title={t('focus.clear')}
                className={s.focusChip}
                style={{ '--focus-color': focusTarget.color }}
              >
                <span className={s.focusChipDot} />
                {t('focus.focusedOn', { name: focusTarget.name })}
                <span aria-hidden="true">✕</span>
              </button>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            onClick={() => setShowWidgetConfig(v => !v)}
            title={t('dashboard.configureWidgets')}
            aria-label={t('dashboard.configureWidgets')}
            aria-pressed={showWidgetConfig}
            style={{
              background: showWidgetConfig ? 'rgba(var(--kt-ink-rgb), 0.1)' : 'transparent',
              border: '1px solid rgba(var(--kt-ink-rgb), 0.15)', borderRadius: 8,
              padding: '7px 10px', cursor: 'pointer', color: DARK.textMid,
              display: 'flex', alignItems: 'center', gap: 4, fontSize: 12,
            }}
          >
            <Settings size={14} />
          </button>
          <button
            onClick={() => setShowForm(v => !v)}
            data-tour="new-project"
            className={s.newProjectBtn}
            onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.04)'; e.currentTarget.style.background = 'var(--accent-2, #c8ccd1)' }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.background = BRAND }}
          >
            <Plus size={14} /> {t('dashboard.newProject')}
          </button>
        </div>
      </div>

      {/* Widget configuration panel */}
      {showWidgetConfig && (
        <div style={{
          background: DARK.surface, border: `1px solid ${DARK.border}`, borderRadius: 10,
          padding: '12px 16px', margin: '0 0 16px',
        }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: DARK.textMid, fontWeight: 600, marginRight: 8 }}>{t('dashboard.widgetsLabel')}</span>
            {WIDGET_CONFIG_IDS.map(id => (
              <button
                key={id}
                onClick={() => toggleWidget(id)}
                style={{
                  background: w(id) ? 'color-mix(in srgb, var(--kt-hit) 12%, transparent)' : 'rgba(var(--kt-ink-rgb), 0.076)',
                  border: `1px solid ${w(id) ? 'color-mix(in srgb, var(--kt-hit) 30%, transparent)' : 'rgba(var(--kt-ink-rgb), 0.1)'}`,
                  borderRadius: 6, padding: '4px 10px', cursor: 'pointer',
                  fontSize: 11, color: w(id) ? BRAND : DARK.textDim,
                  display: 'flex', alignItems: 'center', gap: 4, transition: 'all 0.15s',
                }}
              >
                {w(id) ? <Eye size={11} /> : <EyeOff size={11} />}
                {widgetLabels[id]}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 11, color: DARK.textDim, marginTop: 8 }}>{t('dashboard.widgetDragHint')}</div>
        </div>
      )}

      {/* Create form */}
      {showForm && (
        <div className={s.createForm}>
          <div className={s.createFormRow}>
            <input autoFocus placeholder={t('dashboard.projectNamePlaceholder')} value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && name.trim() && createMut.mutate()}
              className={`${s.inputField} ${s.inputName}`} />
            <input placeholder={t('dashboard.descriptionPlaceholder')} value={desc}
              onChange={e => setDesc(e.target.value)}
              className={`${s.inputField} ${s.inputDesc}`} />
            <button onClick={() => setShowForm(false)} className={s.cancelBtn}>{t('cancel')}</button>
            <button disabled={!name.trim() || createMut.isPending} onClick={() => createMut.mutate()}
              className={s.createBtn}
              style={{ opacity: !name.trim() ? 0.45 : 1 }}>
              {createMut.isPending ? t('creating') : t('create')}
            </button>
          </div>
        </div>
      )}

      {/* Stat cards */}
      {/* The checklist replaces `GettingStarted`, which appeared only while there
          were zero projects and so introduced exactly one of the six things worth
          knowing (ADR-0148). This one is derived from live data and removes itself
          when complete. */}
      {!isLoading && (
        <OnboardingChecklist projects={projects} decisions={decisions} />
      )}

      {w('stat-cards') && !isLoading && projects.length > 0 && (
        <div data-tour="stat-cards">
          <StatCards metrics={command.metrics} completions={completions} />
        </div>
      )}

      {/* Tab bar */}
      <div className={s.tabBar}>
        {[
          { key: 'now',      label: t('dashboard.tabNow'),   icon: <Crosshair size={13} /> },
          { key: 'projects', label: t('nav.projects'),       icon: <FolderOpen size={13} /> },
          { key: 'tasks',    label: t('dashboard.allTasks'), icon: <ListChecks size={13} /> },
          { key: 'mywork',   label: t('dashboard.myWork'),   icon: <User size={13} /> },
          { key: 'progress', label: t('dashboard.progress'), icon: <TrendingUp size={13} /> },
          { key: 'health',   label: t('dashboard.health'),   icon: <Shield size={13} /> },
          { key: 'compare',  label: t('dashboard.compare'),  icon: <GitCompare size={13} /> },
          { key: 'charts',   label: t('dashboard.charts'),   icon: <BarChart2 size={13} /> },
        ].map(tabItem => (
          <button key={tabItem.key} onClick={() => setTab(tabItem.key)}
            className={`${s.tabBtn} ${tab === tabItem.key ? s.tabBtnActive : s.tabBtnInactive}`}>
            {tabItem.icon}{tabItem.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className={`${s.contentArea} ${isMobile ? s.contentPadMobile : s.contentPadDesktop}`}>
        {isLoading ? (
          <div className={s.loadingWrap}>
            <div className={s.loadingSpinner} />
            {t('loading')}
          </div>
        ) : tab === 'projects' ? (
          projectsSection
        ) : tab === 'progress' ? (
          <ViewProgress projects={active} pinned={pinned} onTogglePin={handleTogglePin} />
        ) : tab === 'health' ? (
          <ViewHealth projects={active} pinned={pinned} onTogglePin={handleTogglePin} />
        ) : tab === 'tasks' ? (
          <>
            {/* A narrowed list has to say so. `?only=` arrives from a stat card the
                reader may have clicked several screens ago, and a silently filtered
                list that looks like the whole list is the bug ADR-0083 describes —
                so the slice is named where the rows are, with the way out beside it. */}
            {only !== 'all' && (
              <div className={s.sliceChip}>
                <span>{t(SLICE_LABEL_KEY[only] || 'dashboard.sliceAll')}</span>
                <button type="button" onClick={() => patchDashParams({ only: null })}>
                  {t('dashboard.sliceClear')}
                </button>
              </div>
            )}
          <ViewTasks
            projects={active}
            only={only}
            onOpenTask={(task) => navigate(taskHref(task))}
          />
          </>
        ) : tab === 'compare' ? (
          <ViewCompare projects={active} />
        ) : tab === 'charts' ? (
          <IdentityChartsView
            data={hubStats}
            selectedIdentityId={chartIdentityId}
            onSelectIdentity={setChartIdentityId}
            onNavigate={(projectId) => navigate(nodeHref({ id: projectId, type: 'project' }, typeByKey))}
          />
        ) : tab === 'mywork' ? (
          <div className={`${s.myWorkGrid} ${isMobile ? s.myWorkGridMobile : s.myWorkGridDesktop}`}>
            <div>
              <div className={s.sectionHeader}>
                <User size={14} color={BRAND} />
                <h2 className={s.sectionTitle}>{t('dashboard.activeWork')}</h2>
              </div>
              <div className={s.sectionPanel}>
                <MyWorkSection projects={projects} />
              </div>
            </div>
            <div>
              <div className={s.sectionHeader}>
                <Activity size={14} color={BRAND} />
                <h2 className={s.sectionTitle}>{t('dashboard.recentActivity')}</h2>
              </div>
              <div className={s.sectionPanel}>
                <ActivityFeed activities={activities} />
              </div>
            </div>
          </div>
        ) : (
          <div className={`${s.commandLayout} ${isMobile ? s.commandLayoutMobile : s.commandLayoutDesktop}`}>
            {showWidgetConfig ? (
              <DndContext sensors={widgetSensors} collisionDetection={closestCenter} onDragEnd={handleWidgetDragEnd}>
                <div className={s.commandMainColumn}>
                  <WidgetColumn
                    colKey="main" ids={widgetOrder.main.filter(w)} widgets={widgetsById}
                    editing emptyLabel={t('dashboard.widgetColumnEmpty')}
                  />
                </div>
                <div className={s.commandSidebarColumn}>
                  <WidgetColumn
                    colKey="sidebar" ids={widgetOrder.sidebar.filter(w)} widgets={widgetsById}
                    editing emptyLabel={t('dashboard.widgetColumnEmpty')}
                  />
                </div>
              </DndContext>
            ) : (
              <>
                <div className={s.commandMainColumn}>
                  <WidgetColumn colKey="main" ids={widgetOrder.main.filter(w)} widgets={widgetsById} editing={false} />
                </div>
                <div className={s.commandSidebarColumn}>
                  <WidgetColumn colKey="sidebar" ids={widgetOrder.sidebar.filter(w)} widgets={widgetsById} editing={false} />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
