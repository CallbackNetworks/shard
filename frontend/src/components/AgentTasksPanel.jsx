import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Bot, ChevronDown, ChevronRight, Clock } from 'lucide-react'
import { getAgentSummary, getActivity } from '../api/client'
import { qk } from '../api/queryKeys'
import { STATUS_MAP } from '../constants/theme'
import { PriorityChip } from './TaskIcons'
import ActivityFeed from './dashboard/ActivityFeed'
import s from './AgentTasksPanel.module.css'

const DAY_MS = 24 * 60 * 60 * 1000
const RECENT_DAYS = 7
const SILENT_DAYS = 30

/**
 * How recently an agent was heard from — what the dot on its row means (ADR-0173).
 *
 * The row used to carry a green "Active" chip for every agent whose key was
 * enabled, including one last seen five months earlier, so green meant "has a
 * working credential" while reading as "healthy" — and green is a task-state
 * colour besides (ADR-0088). Whether a key is enabled is configuration; whether
 * the agent is doing anything is this.
 */
export function agentLiveness(agent, now = Date.now()) {
  if (!agent.active) return 'disabled'
  const seen = agent.last_used_at ? new Date(agent.last_used_at).getTime() : null
  if (!seen || !Number.isFinite(seen)) return 'silent'
  const days = (now - seen) / DAY_MS
  if (days <= RECENT_DAYS) return 'recent'
  if (days <= SILENT_DAYS) return 'idle'
  return 'silent'
}

const LIVENESS_KEY = {
  recent: 'agent.livenessRecent',
  idle: 'agent.livenessIdle',
  silent: 'agent.livenessSilent',
  disabled: 'agent.inactive',
}

function StatusBar({ counts }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  if (total === 0) return null
  return (
    <div className={s.statusBar}>
      {Object.entries(counts).map(([status, count]) => {
        if (!count) return null
        return (
          <div
            key={status}
            className={s.statusBarSegment}
            style={{ flex: count, background: STATUS_MAP[status]?.color }}
            title={`${status}: ${count}`}
          />
        )
      })}
    </div>
  )
}

function AgentRow({ agent }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const liveness = agentLiveness(agent)
  const total = Object.values(agent.task_counts).reduce((a, b) => a + b, 0)
  const lastSeen = agent.last_used_at
    ? new Date(agent.last_used_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null

  const { data: recentActivity = [] } = useQuery({
    queryKey: qk.agentActivity(agent.agent_name),
    queryFn: () => getActivity({ actor: `api:${agent.agent_name}`, limit: 10 }),
    enabled: expanded,
  })

  return (
    <div className={s.agent}>
      <button type="button" className={s.agentHead} onClick={() => setExpanded(v => !v)} aria-expanded={expanded}>
        <span className={`${s.dot} ${s[liveness]}`} aria-hidden="true" />
        <span className={s.agentMain}>
          <span className={s.agentName}>{agent.agent_name}</span>
          <span className={s.agentMeta}>
            {t(LIVENESS_KEY[liveness])}
            {lastSeen && (
              <>
                {' · '}
                <Clock size={10} aria-hidden="true" /> {lastSeen}
              </>
            )}
            {total > 0 && <> · {t('agent.taskCount', { count: total })}</>}
          </span>
          <StatusBar counts={agent.task_counts} />
        </span>
        {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
      </button>

      {expanded && agent.tasks.length > 0 && (
        <div className={s.section}>
          {agent.tasks.map(task => {
            const sm = STATUS_MAP[task.status] || {}
            return (
              <div key={task.id} className={s.taskRow}>
                <span className={s.taskStatus} style={{ color: sm.color }}>{sm.labelKey ? t(sm.labelKey) : task.status}</span>
                <span className={s.taskTitle}>{task.title}</span>
                <PriorityChip priority={task.priority} compact />
              </div>
            )
          })}
        </div>
      )}

      {expanded && (
        <div className={s.section}>
          <div className={s.sectionTitle}>{t('agent.recentActivity')}</div>
          {recentActivity.length > 0 ? (
            <ActivityFeed activities={recentActivity} />
          ) : (
            <div className={s.none}>{t('agent.noRecentActivity')}</div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * The agents, as one line until asked for more (ADR-0173). Eleven full cards used
 * to sit between the work list and everything below it — about 790px — on a page
 * whose first job is "what should I do now", which an agent roster does not
 * answer. The summary line keeps the one fact worth seeing every morning: whether
 * any agent has gone quiet.
 */
export default function AgentTasksPanel() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { data: agents = [], isLoading, isError } = useQuery({
    queryKey: qk.agentSummary(),
    queryFn: getAgentSummary,
  })

  const relevant = agents.filter(a => a.active || Object.values(a.task_counts).some(c => c > 0))
  const now = Date.now()
  const recent = relevant.filter(a => agentLiveness(a, now) === 'recent').length
  const silent = relevant.filter(a => agentLiveness(a, now) === 'silent').length

  // No agents, no panel (ADR-0174): on a fresh install the default tab opened on
  // "No tasks assigned to agents", a sentence about a concept nothing had introduced.
  if (!isLoading && !isError && relevant.length === 0) return null

  return (
    <section className={s.panel} aria-labelledby="agent-workload-title">
      {isLoading || isError ? (
        <div className={s.summary}>
          <Bot size={14} aria-hidden="true" />
          <h2 id="agent-workload-title" className={s.summaryTitle}>{t('agent.workload')}</h2>
          <span className={s.summaryText}>{isLoading ? t('loading') : t('agent.loadFailed')}</span>
        </div>
      ) : (
        <>
          <h2 id="agent-workload-title" className={s.summaryHeading}>
            <button type="button" className={`${s.summary} ${s.summaryButton}`} onClick={() => setOpen(v => !v)} aria-expanded={open}>
              <Bot size={14} aria-hidden="true" />
              <span className={s.summaryTitle}>{t('agent.workload')}</span>
              <span className={s.summaryText}>
                {t('agent.summary', { count: relevant.length, recent })}
                {silent > 0 && <span className={s.silentNote}> · {t('agent.summarySilent', { count: silent, days: SILENT_DAYS })}</span>}
              </span>
              {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            </button>
          </h2>
          {open && (
            <div className={s.list}>
              {/* What an agent is, said once, where the word first matters. */}
              <p className={s.explainer}>
                {t('agent.explainer')}{' '}
                <Link to="/api-keys" className={s.explainerLink}>{t('agent.manageKeys')}</Link>
              </p>
              {relevant.map(agent => (
                <AgentRow key={agent.agent_id} agent={agent} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
