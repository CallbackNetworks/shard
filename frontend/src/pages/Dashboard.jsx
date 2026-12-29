import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Link, useNavigationType, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { getAncestry, getBulletin, getDecisions, getGoals, getProjects } from '../api/client'
import { qk } from '../api/queryKeys'
import { useIdentityFocus } from '../context/IdentityFocusContext'
import useClock from '../hooks/useClock'
import { clockOf } from '../utils/bulletin'
import { SLICES, deriveCommandCenter } from '../utils/commandCenter'
import { landing, openGoals, readGoal } from '../utils/goalOutlook'
import { ownerOf } from '../utils/projectGroups'
import { refreshInterval, useUiPrefs } from '../utils/uiPrefs'
import Foot from '../components/bulletin/Foot'
import Third from '../components/bulletin/Third'
import OnboardingChecklist from '../components/onboarding/OnboardingChecklist'
import NewProject from '../components/overview/NewProject'
import OverviewScene from '../components/overview/OverviewScene'
import ProjectRows from '../components/overview/ProjectRows'
import TaskRows from '../components/overview/TaskRows'
import b from '../components/bulletin/Bulletin.module.css'
import s from '../components/overview/Overview.module.css'

const TABS = ['now', 'projects', 'tasks']
const SORTS = ['late', 'failed', 'done']
const ORDERS = ['project', 'owner', 'date']
// Tabs this page had before ADR-0183. A bookmark lands on the angle that answers it now.
const RETIRED = {
  progress: { tab: 'projects', sort: 'done' }, health: { tab: 'projects' }, compare: { tab: 'projects' },
  charts: { tab: 'projects' }, mywork: { tab: 'tasks', by: 'owner' },
}
const NONE = []
const TICK = 5 * 60000
const oneOf = (value, list) => (list.includes(value) ? value : list[0])

/**
 * The Overview (ADR-0183): three angles on the same units of work. Now is the scene
 * alone, Projects is a row for each, Tasks is the list behind every number. The bar along
 * the bottom points at what waits on the other pages.
 *
 * Which angle, which slice and what order are all in the address, so a number can link to
 * its list and Back goes back.
 */
export default function Dashboard({ onNewTask }) {
  const { t, i18n } = useTranslation()
  const prefs = useUiPrefs()
  const clock = useClock()
  const { focusTarget, filterProjects, clearFocus } = useIdentityFocus()
  const [params, setParams] = useSearchParams()

  const asked = params.get('tab'), making = params.get('new') === 'project'
  const tab = making ? 'projects' : oneOf(asked, TABS)
  const only = oneOf(params.get('only'), Object.keys(SLICES))
  const by = oneOf(params.get('by'), ORDERS), sort = oneOf(params.get('sort'), SORTS)
  // One project's tasks alone: where a number about that project links to (ADR-0184).
  const within = tab === 'tasks' ? params.get('project') : null
  const go = useCallback((next, options) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), options), [setParams])
  useEffect(() => { if (RETIRED[asked]) go(RETIRED[asked], { replace: true }) }, [asked, go])
  const plain = (value, list) => (value === list[0] ? null : value)
  const toTasks = next => {
    const to = { only, by, project: within, ...next }
    go({ tab: 'tasks', only: plain(to.only, Object.keys(SLICES)), by: plain(to.by, ORDERS), project: to.project })
  }

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: qk.projects(), queryFn: getProjects })
  const everything = data || NONE
  const { data: decisions = NONE } = useQuery({ queryKey: qk.decisions('command-center'), queryFn: () => getDecisions(), staleTime: 30000 })
  const { data: goals = NONE } = useQuery({ queryKey: qk.goals(), queryFn: () => getGoals(), staleTime: 30000 })
  const { data: news } = useQuery({
    queryKey: qk.bulletin(), queryFn: getBulletin, refetchInterval: refreshInterval(60000, prefs), staleTime: 30000,
  })
  // One request for every row on screen (ADR-0094).
  const { data: ancestry } = useQuery({
    queryKey: qk.ancestry('projects', everything.map(p => p.id).join(',')),
    queryFn: () => getAncestry(everything.map(p => p.id)), enabled: everything.length > 0, staleTime: 60000,
  })
  const owners = useMemo(() => Object.fromEntries(Object.entries(ancestry || {}).map(([id, entry]) => [id, ownerOf(entry)?.title])), [ancestry])

  // Focus narrows the whole page, not only its project half (ADR-0174).
  const projects = useMemo(() => filterProjects(everything), [filterProjects, everything])
  const active = useMemo(() => projects.filter(p => p.status === 'active'), [projects])
  const archived = useMemo(() => projects.filter(p => p.status === 'archived'), [projects])
  // Counted again every few minutes, not at every tick of the clock.
  const tick = Math.floor(clock.getTime() / TICK)
  const asOf = useMemo(() => new Date(tick * TICK), [tick])
  const command = useMemo(() => deriveCommandCenter(active, asOf), [active, asOf])
  const alone = within ? active.find(p => p.id === within) : null
  const units = useMemo(() => (alone ? deriveCommandCenter([alone], asOf).units : command.units), [alone, command, asOf])
  const { metrics } = command
  // With nothing open and nothing failed there is no question for a picture to answer, so
  // there is no picture (ADR-0176): the words stand where the other angles' heading does.
  const bare = !metrics.open && !command.nextUp.length

  const bar = useMemo(() => {
    const ids = focusTarget ? new Set(projects.map(p => p.id)) : null
    const mine = id => !ids || ids.has(id)
    return {
      waiting: decisions.filter(d => d.decision_status === 'proposed' && mine(d.project_id)).length,
      miss: landing(openGoals(goals.filter(g => !ids || (g.projects || []).some(p => ids.has(p.project_id))).map(readGoal))).miss,
      finished: (news?.stories || NONE).filter(x => x.group === 'finished' && mine(x.project_id)).length,
    }
  }, [focusTarget, projects, decisions, goals, news])

  // The rail is lettering over this page on every angle, as it is over a picture.
  useEffect(() => {
    document.documentElement.setAttribute('data-scene', 'on')
    return () => document.documentElement.removeAttribute('data-scene')
  }, [tab])
  // A new angle starts at its top; Back puts the keyboard at its heading.
  const root = useRef(null), was = useRef(tab), how = useNavigationType()
  useEffect(() => {
    if (was.current === tab) return
    was.current = tab
    const main = document.getElementById('main-content')
    // Back to a list puts it where it was left (`useKeptScroll`).
    if (main && (how !== 'POP' || tab === 'now')) main.scrollTop = 0
    if (how === 'POP') root.current?.querySelector('h1[tabindex], h1 a')?.focus({ preventScroll: true })
  }, [tab, how])

  // Back between two filters leaves the keyboard on the one that is no longer chosen.
  useEffect(() => {
    const at = document.activeElement
    if (how === 'POP' && root.current?.contains(at) && at.matches('[aria-pressed="false"]')) at.parentElement.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [only, by, sort, how])
  // A form that closes and a button that goes away must not take the keyboard with them.
  const wasMaking = useRef(making)
  useEffect(() => {
    if (wasMaking.current && !making) root.current?.querySelector('[data-tour="new-project"]')?.focus({ preventScroll: true })
    wasMaking.current = making
  }, [making])
  const unfocus = () => { clearFocus(); root.current?.querySelector('nav [aria-current]')?.focus({ preventScroll: true }) }

  const everyProject = () => { toTasks({ project: null }); root.current?.querySelector('nav [aria-current]')?.focus({ preventScroll: true }) }

  // No project at all: the form is the page, and there is nothing to cancel back to.
  const first = !!data && !everything.length
  const checklist = data && <div className={s.start}><OnboardingChecklist projects={everything} decisions={decisions} /></div>
  const link = (to, words) => <Link to={to}>{words}</Link>
  return (
    <div className={b.scene} ref={root} data-segment={tab}>
      <nav className={b.tabs} aria-label={t('overview.angles')} data-tour="overview-tabs">
        {TABS.map(key => (
          <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => go({ tab: key === 'now' ? null : key })}>{t(`overview.${key}`)}</button>
        ))}
      </nav>
      {data && tab !== 'tasks' && !(tab === 'now' ? bare : !active.length) && (
        <p className={`${s.sum} ${tab === 'now' ? s.onNow : ''}`} data-tour="stat-cards">
          <span>
            {metrics.overdue > 0 ? link('?tab=tasks&only=overdue', t('scene.late', { count: metrics.overdue })) : t('scene.nothingLate')}
            {metrics.failed > 0 && <>{t('scene.comma')}{link('?tab=tasks&only=failed', t('scene.failed', { count: metrics.failed }))}</>}
          </span>
          {tab === 'now' && <span>{metrics.dueSoon > 0 ? link('?tab=tasks&only=due_week', t('scene.dueWeek', { count: metrics.dueSoon })) : t('scene.nothingDue')}</span>}
        </p>
      )}
      {(alone || focusTarget) && (
        <p className={s.focus}><span>{t('overview.focused', { name: (alone || focusTarget).name })}</span><button type="button" onClick={alone ? everyProject : unfocus}>{t('overview.unfocus')}</button></p>
      )}

      {isLoading && <p className={b.sr} role="status">{t('loading')}</p>}
      {isError && !data && (
        <div className={b.desk}>
          <Third id="error" short tag={t('overview.noAnswer')} title={t('overview.error')} line={<button type="button" onClick={() => refetch()}>{t('overview.retry')}</button>} />
        </div>
      )}
      {data && tab === 'now' && bare && (
        <section className={`${s.board} ${s.bare}`}>
          <div className={s.top}><h1 tabIndex={-1}>{t('scene.clear')}</h1></div>
          {checklist}
        </section>
      )}
      {data && tab === 'now' && !bare && <OverviewScene projects={active} command={command} start={checklist} />}
      {data && tab === 'projects' && (
        <ProjectRows
          projects={active} archived={archived} owners={owners} now={asOf} sort={sort}
          onSort={key => go({ tab: 'projects', sort: plain(key, SORTS) })}
          onNew={() => go({ tab: 'projects', new: 'project' }, { replace: true })}
          form={(making || first) && <NewProject asked={making} onClose={first ? null : () => go({ tab: 'projects' }, { replace: true })} />}
          // Now shows the first steps while nothing is waiting; once something is, they are here.
          note={active.length ? command.nextUp.length > 0 && checklist : <p className={s.none}>{focusTarget ? t('focus.empty') : t('overview.noProjects')}</p>}
        />
      )}
      {data && tab === 'tasks' && (
        <TaskRows units={units} owners={owners} only={only} by={by} now={clock.getTime()} onOnly={key => toTasks({ only: key })} onBy={key => toTasks({ by: key })} onNew={onNewTask} />
      )}

      <Foot now={clock}>
        {bar.waiting > 0 && link('/decisions', t('overview.decisions', { count: bar.waiting }))}
        {bar.miss > 0 && link('/goals?view=landing', t('overview.goalsMiss', { count: bar.miss }))}
        {bar.finished > 0 && link('/activity', news.left ? t('overview.finishedSince', { count: bar.finished, time: clockOf(news.since, i18n.language, clock) }) : t('overview.finishedDay', { count: bar.finished }))}
      </Foot>
    </div>
  )
}
