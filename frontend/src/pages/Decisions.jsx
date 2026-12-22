import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import {
  getDecisions, getProjects,
  createDecision, updateDecision, deleteDecision,
  exportDecision, supersedeDecision, unsupersedeDecision,
  linkDecisionToWork, unlinkDecisionFromWork,
  linkDecisionRelation, unlinkDecisionRelation,
} from '../api/client'
import { qk } from '../api/queryKeys'
import MarkdownEditor from '../components/MarkdownEditor'
import DecisionAsk from '../components/decisions/DecisionAsk'
import DecisionCard from '../components/decisions/DecisionCard'
import DecisionGraph from '../components/decisions/DecisionGraph'
import DecisionLog from '../components/decisions/DecisionLog'
import GovernPicker from '../components/decisions/GovernPicker'
import { BRAND } from '../constants/theme'
import { chainOf, isSettled, orderDecisions } from '../utils/decisionLanes'
import { decisionMatches } from '../utils/decisionRoom'
import FormModal from '../components/shared/FormModal'
import { stillNow } from '../hooks/useStillMotion'
import { useInvalidatingMutation } from '../hooks/useCrudMutations'
import FormField from '../components/shared/FormField'
import s from './Decisions.module.css'

const TEMPLATE_DESC = `## Context\n\n\n## Decision\n\n\n## Consequences\n`

const DECISION_SNIPPETS = [
  { key: 'context', text: '## Context\n\n' },
  { key: 'decision', text: '## Decision\n\n' },
  { key: 'consequences', text: '## Consequences\n\n' },
  { key: 'tradeoffs', text: '## Tradeoffs\n\n- \n' },
  { key: 'followups', text: '## Follow-ups\n\n- [ ] \n' },
]

function DecisionForm({ projects, initial, onSave, onClose }) {
  const { t } = useTranslation()
  const [form, setForm] = useState(initial ? {
    name: initial.name,
    description: initial.description || '',
    project_id: initial.project_id,
    color: initial.color || BRAND,
  } : {
    name: '',
    description: TEMPLATE_DESC,
    project_id: projects[0]?.id || '',
    color: BRAND,
  })

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }))
  const insertSnippet = (text) => {
    setForm(f => ({
      ...f,
      description: `${f.description || ''}${f.description?.endsWith('\n') ? '' : '\n\n'}${text}`,
    }))
  }

  return (
    <FormModal
      title={initial ? t('decisions.editTitle') : t('decisions.createTitle')}
      onClose={onClose}
      onSubmit={() => form.name.trim() && form.project_id && onSave(form)}
      submitLabel={initial ? t('save') : t('create')}
      submitDisabled={!form.name.trim() || !form.project_id}
      wide
    >
      <FormField label={t('decisions.projectLabel')} required>
        <select value={form.project_id} onChange={e => set('project_id', e.target.value)} className="kt-input">
          {projects.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </FormField>

      <FormField label={t('decisions.nameLabel')} required>
        <input value={form.name} onChange={e => set('name', e.target.value)}
          placeholder={t('decisions.namePlaceholder')} className="kt-input" />
      </FormField>

      <FormField label={t('decisions.descriptionLabel')}>
        <div className="kt-decision-editor-tools">
          {DECISION_SNIPPETS.map(snippet => (
            <button key={snippet.key} type="button" onClick={() => insertSnippet(snippet.text)}>
              {t(`decisions.snippet.${snippet.key}`)}
            </button>
          ))}
        </div>
        <MarkdownEditor
          value={form.description}
          onChange={val => set('description', val)}
          placeholder={t('decisions.contextPlaceholder')}
          minHeight={260}
        />
      </FormField>
    </FormModal>
  )
}

// One picker for every decision -> decision relation (ADR-0127). Three modals listing
// the same rows and differing only in their heading would be three places to fix when the
// list needs a search box — which it did the moment production held a hundred records.
const DECISION_LINK_RELATIONS = {
  supersedes: { title: 'decisions.supersedeTitle', hint: 'decisions.supersedeHint', none: 'decisions.supersedeNone' },
  requires: { title: 'decisions.requiresTitle', hint: 'decisions.requiresHint', none: 'decisions.linkNone' },
  conflicts_with: { title: 'decisions.conflictsTitle', hint: 'decisions.conflictsHint', none: 'decisions.linkNone' },
}

function DecisionLinkPicker({ decision, relType, candidates, projectMap, onPick, onClose }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const copy = DECISION_LINK_RELATIONS[relType]
  const shown = candidates.filter(c => decisionMatches(c, query, projectMap[c.project_id]))

  return (
    <FormModal
      title={t(copy.title, { name: decision.name })}
      onClose={onClose}
      onSubmit={onClose}
      submitLabel={t('close')}
    >
      <div className="kt-page-subtitle" style={{ marginBottom: 10 }}>{t(copy.hint)}</div>
      {candidates.length === 0 ? (
        <div className="kt-empty">{t(copy.none)}</div>
      ) : (
        <>
          <label className={s.search} style={{ marginBottom: 8 }}>
            <Search size={12} />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={t('decisions.searchPlaceholder')}
              aria-label={t('decisions.searchPlaceholder')}
            />
          </label>
          <div className={s.supersedeList}>
            {shown.map(c => (
              <button key={c.id} type="button" className={s.supersedeOption} onClick={() => onPick(c)}>
                <span>{c.name}</span>
                {/* Which project a candidate is in matters here in a way it does not on a
                    card: `requires` and `conflicts_with` reach across projects, so two
                    similarly named records are told apart by where they live. */}
                <em>{projectMap[c.project_id] || t('decisions.unfiledGroup')} · {t(`decisions.${c.decision_status || 'proposed'}`)}</em>
              </button>
            ))}
            {shown.length === 0 && <div className="kt-empty">{t('decisions.linkNone')}</div>}
          </div>
        </>
      )}
    </FormModal>
  )
}

export default function Decisions() {
  const { t } = useTranslation()
  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  // `{ decision, relType }` — one bit of state for all three decision -> decision
  // relations, because they are one picker (ADR-0127).
  const [linkTarget, setLinkTarget] = useState(null)
  const [governTarget, setGovernTarget] = useState(null)
  const [filterProject, setFilterProject] = useState('')
  const [query, setQuery] = useState('')
  // 'history' | 'replaced' | 'waiting' | 'graph'. The history is the page; the graph
  // (ADR-0128) answers how records hang together through every relation, not only
  // replacement, which is a question once there are edges.
  const [tab, setTab] = useState('history')
  const [openId, setOpenId] = useState(null)
  // The answer just given: named beside the count, because an old proposal takes its
  // place far down the history rather than under your eyes.
  const [answered, setAnswered] = useState(null)
  const [includeUnconnected, setIncludeUnconnected] = useState(false)
  const [graphSelection, setGraphSelection] = useState(null)

  const { data: allDecisions = [], isLoading } = useQuery({
    queryKey: qk.decisions(filterProject, ''),
    queryFn: () => getDecisions({
      ...(filterProject ? { project_id: filterProject } : {}),
    }),
  })

  const { data: projects = [] } = useQuery({
    queryKey: qk.projects(),
    queryFn: getProjects,
  })

  const projectMap = useMemo(
    () => Object.fromEntries(projects.map(p => [p.id, p.name])),
    [projects],
  )

  const decisionById = useMemo(() => new Map(allDecisions.map(d => [d.id, d])), [allDecisions])
  // Resolved through the live map rather than held in state: a card built from a stale
  // copy would keep showing the relation you just cut.
  const selectedDecision = graphSelection ? decisionById.get(graphSelection) : null

  const ordered = useMemo(() => orderDecisions(allDecisions), [allDecisions])
  const queue = useMemo(() => ordered.filter(d => !isSettled(d)), [ordered])
  const settled = useMemo(() => ordered.filter(isSettled), [ordered])
  const chains = useMemo(() => chainOf(settled), [settled])

  // A search keeps whole chains: a line that ran off to a row the search had hidden
  // would say a decision was replaced and not by what.
  const search = useCallback((list) => {
    if (!query.trim()) return list
    const hit = new Set(list.filter(d => decisionMatches(d, query, projectMap[d.project_id])).map(d => chains.get(d.id) ?? d.id))
    return list.filter(d => hit.has(chains.get(d.id) ?? d.id))
  }, [query, projectMap, chains])

  const history = useMemo(() => search(settled), [search, settled])
  // Every chain, newest member first, one after another; then what was simply dropped.
  const replaced = useMemo(() => {
    const groups = new Map()
    for (const d of history) {
      const id = chains.get(d.id)
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push(d)
    }
    return [...groups.values()].filter(g => g.length > 1 || (g[0].decision_status !== 'accepted')).flat()
  }, [history, chains])
  const waiting = useMemo(() => search(queue), [search, queue])
  const retiredCount = history.filter(d => d.decision_status !== 'accepted').length

  const createDecisionMut = useInvalidatingMutation({
    mutationFn: (form) => createDecision(form.project_id, {
      name: form.name,
      color: form.color || BRAND,
      description: form.description,
      decision_status: 'proposed',
      source: 'manual',
    }),
    invalidateKeys: [['decisions']],
    onSuccess: () => setShowForm(false),
  })

  const editDecision = useInvalidatingMutation({
    mutationFn: ({ id, data }) => updateDecision(id, data),
    invalidateKeys: [['decisions']],
    onSuccess: () => setEditTarget(null),
  })

  const removeDecision = useInvalidatingMutation({
    mutationFn: ({ id }) => deleteDecision(id),
    invalidateKeys: [['decisions']],
  })

  const supersede = useInvalidatingMutation({
    mutationFn: ({ id, supersededId }) => supersedeDecision(id, supersededId),
    invalidateKeys: [['decisions']],
    onSuccess: () => setLinkTarget(null),
  })

  // `requires` / `conflicts_with` are plain edges, so they go through the generic edge
  // surface (ADR-0118's rule; `supersedes` is the one exception because the edge and the
  // far end's status are a single act).
  const linkRelation = useInvalidatingMutation({
    mutationFn: ({ id, otherId, relType }) => linkDecisionRelation(id, otherId, relType),
    invalidateKeys: [['decisions']],
    onSuccess: () => setLinkTarget(null),
  })

  const unlinkRelation = useInvalidatingMutation({
    mutationFn: ({ id, otherId, relType }) => unlinkDecisionRelation(id, otherId, relType),
    invalidateKeys: [['decisions']],
  })

  const unsupersede = useInvalidatingMutation({
    mutationFn: ({ id, supersededId }) => unsupersedeDecision(id, supersededId),
    invalidateKeys: [['decisions']],
  })

  // `governs` writes go through the generic edge surface (ADR-0118); the two client
  // helpers for it existed from the start with no caller, which is why the relation
  // could be read on a card and created by nothing.
  const govern = useInvalidatingMutation({
    mutationFn: ({ id, nodeId }) => linkDecisionToWork(id, nodeId),
    invalidateKeys: [['decisions'], ['governing-decisions']],
  })

  const ungovern = useInvalidatingMutation({
    mutationFn: ({ id, nodeId }) => unlinkDecisionFromWork(id, nodeId),
    invalidateKeys: [['decisions'], ['governing-decisions']],
  })

  // Rejecting records the outcome; it does not erase the record. A decision that was
  // considered and turned down is still something that was decided (ADR-0118). Every
  // status is reachable from every other one except `superseded`, which the supersession
  // edge owns — the card offers no button that would contradict an edge.
  const handleStatus = (d, status) => editDecision.mutate({ id: d.id, data: { decision_status: status } })

  const handleAnswer = (d, status) => {
    handleStatus(d, status)
    setAnswered({ id: d.id, name: d.name, status })
  }

  const jump = (id) => {
    const target = decisionById.get(id)
    if (!target) return
    setQuery('')
    setTab(isSettled(target) ? 'history' : 'waiting')
    setOpenId(id)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.getElementById(`decision-${id}`)?.scrollIntoView({ block: 'center', behavior: stillNow() ? 'auto' : 'smooth' })
    }))
  }

  const handleEdit = (d) => setEditTarget(d)

  const handleDelete = (d) => {
    if (window.confirm(t('issue.deleteConfirm', { title: d.name }))) {
      removeDecision.mutate({ id: d.id })
    }
  }

  // `newer` replaced `older`; withdrawing is the same act whether it is asked for on the
  // chip of a card or on the rail that draws the same edge inside a chain.
  const handleUnsupersede = (newer, older) => {
    if (!newer || !older) return
    const name = older.title || older.name
    if (window.confirm(t('decisions.unsupersedeConfirm', { name }))) {
      unsupersede.mutate({ id: newer.id, supersededId: older.id })
    }
  }

  const handleLink = (d, relType) => setLinkTarget({ decision: d, relType })

  const handleUnlink = (d, node, relType) => {
    const key = relType === 'requires' ? 'decisions.unrequireConfirm' : 'decisions.unconflictConfirm'
    if (window.confirm(t(key, { name: node.title }))) {
      unlinkRelation.mutate({ id: d.id, otherId: node.id, relType })
    }
  }

  const handleUngovern = (d, node) => {
    if (window.confirm(t('decisions.ungovernConfirm', { name: node.title }))) {
      ungovern.mutate({ id: d.id, nodeId: node.id })
    }
  }

  const handleExport = async (d) => {
    try {
      const md = await exportDecision(d.id)
      const blob = new Blob([md], { type: 'text/markdown' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `decision-${d.name.replace(/\s+/g, '-').toLowerCase()}.md`
      a.click()
      URL.revokeObjectURL(url)
    } catch { /* ignore */ }
  }

  // What may sit at the far end of each relation. `supersedes` stays inside one project —
  // that is ADR-0118's rule and the server refuses the cycle anyway. The other two reach
  // across projects on purpose: an organization-level decision being the premise of a
  // project-level one is the interesting case, not an edge case, and nothing in the
  // declaration restricts it.
  const linkCandidates = (() => {
    if (!linkTarget) return []
    const { decision: subject, relType } = linkTarget
    const already = new Set([
      ...(subject[relType] || []).map(n => n.id),
      ...(relType === 'requires' ? (subject.required_by || []).map(n => n.id) : []),
    ])
    // Filtered against the *unfiltered* set: the search box narrows what you are reading,
    // not what you are allowed to connect to.
    return allDecisions.filter(d => {
      if (d.id === subject.id || already.has(d.id)) return false
      if (relType !== 'supersedes') return true
      return d.project_id === subject.project_id
        && !(subject.supersedes || []).some(n => n.id === d.id)
        && !(d.supersedes || []).some(n => n.id === subject.id)
    })
  })()

  const cardProps = {
    onStatus: handleStatus,
    onEdit: handleEdit,
    onDelete: handleDelete,
    onExport: handleExport,
    onSupersede: (d) => handleLink(d, 'supersedes'),
    onUnsupersede: handleUnsupersede,
    onLink: handleLink,
    onUnlink: handleUnlink,
    onGovern: setGovernTarget,
    onUngovern: handleUngovern,
  }

  const renderOpen = (d) => <DecisionCard decision={d} bare {...cardProps} />
  const tabs = [
    ['history', t('decisions.tabHistory'), history.length],
    ['replaced', t('decisions.tabReplaced'), retiredCount],
    ['waiting', t('decisions.tabWaiting'), waiting.length],
    ['graph', t('decisions.tabRelations'), null],
  ]
  const shown = { history, replaced, waiting }[tab]
  const variant = { history: 'history', replaced: 'chains', waiting: 'open' }[tab]

  if (isLoading) return <div className={s.pending} role="status" aria-label={t('loading')} />

  return (
    <div>
      <DecisionAsk
        queue={queue}
        projectMap={projectMap}
        onAnswer={handleAnswer}
        said={answered && (
          <span>
            {t(answered.status === 'accepted' ? 'decisions.saidAccepted' : 'decisions.saidTurnedDown')}{' '}
            <button type="button" onClick={() => jump(answered.id)}>{answered.name}</button>
          </span>
        )}
      >
        <button type="button" onClick={() => setShowForm(true)} data-tour="decisions-new">{t('decisions.new')}</button>
      </DecisionAsk>

      <div className={s.bar}>
        <div className={s.tabs} data-tour="decisions-mode">
          {tabs.map(([key, label, count]) => (
            <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} className={tab === key ? s.on : undefined} onClick={() => { setTab(key); setOpenId(null) }}>
              {label}{count != null && <span> {count}</span>}
            </button>
          ))}
        </div>
        <div className={s.narrow} data-tour="decisions-console">
          <select value={filterProject} onChange={e => setFilterProject(e.target.value)} aria-label={t('decisions.projectLabel')}>
            <option value="">{t('decisions.allProjects')}</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('decisions.searchPlaceholder')}
            aria-label={t('decisions.searchPlaceholder')}
          />
        </div>
      </div>

      <div className={s.list} data-tour="decisions-groups">
        {tab === 'graph' ? (
          <>
            <DecisionGraph
              decisions={search(allDecisions)}
              includeUnconnected={includeUnconnected}
              onToggleUnconnected={() => setIncludeUnconnected(v => !v)}
              selectedId={graphSelection}
              onSelect={setGraphSelection}
              projectMap={projectMap}
            />
            {/* Selecting a node has to give you the record's own controls, or the graph
                is a picture you cannot act on (ADR-0128). */}
            {selectedDecision && (
              <div className={s.selected}>
                <DecisionCard decision={selectedDecision} projectName={projectMap[selectedDecision.project_id] || ''} {...cardProps} />
              </div>
            )}
          </>
        ) : shown.length === 0 ? (
          // Only when there is genuinely nothing. A search that matches nothing must
          // not offer "create your first decision" over the top of a hundred of them.
          <p className={s.empty}>
            {allDecisions.length === 0 ? t('decisions.empty')
              : query.trim() ? t('decisions.noMatch')
                : t({ history: 'decisions.noOutcomes', replaced: 'decisions.noChains', waiting: 'decisions.noPendingQueue' }[tab])}
          </p>
        ) : (
          <DecisionLog
            key={tab}
            decisions={shown}
            variant={variant}
            projectMap={projectMap}
            openId={openId}
            onToggle={id => setOpenId(cur => (cur === id ? null : id))}
            onJump={jump}
            renderOpen={renderOpen}
            fresh={answered?.id}
          />
        )}
      </div>

      {(showForm || editTarget) && (
        <DecisionForm
          projects={projects}
          initial={editTarget}
          onSave={(form) => {
            if (editTarget) {
              editDecision.mutate({
                id: editTarget.id,
                data: { name: form.name, description: form.description, color: form.color },
              })
            } else {
              createDecisionMut.mutate(form)
            }
          }}
          onClose={() => { setShowForm(false); setEditTarget(null) }}
        />
      )}

      {linkTarget && (
        <DecisionLinkPicker
          decision={linkTarget.decision}
          relType={linkTarget.relType}
          candidates={linkCandidates}
          projectMap={projectMap}
          onPick={(c) => (linkTarget.relType === 'supersedes'
            ? supersede.mutate({ id: linkTarget.decision.id, supersededId: c.id })
            : linkRelation.mutate({ id: linkTarget.decision.id, otherId: c.id, relType: linkTarget.relType }))}
          onClose={() => setLinkTarget(null)}
        />
      )}

      {governTarget && (
        <GovernPicker
          decision={decisionById.get(governTarget.id) || governTarget}
          onPick={(node) => govern.mutate({ id: governTarget.id, nodeId: node.id })}
          onDrop={(node) => ungovern.mutate({ id: governTarget.id, nodeId: node.id })}
          onClose={() => setGovernTarget(null)}
        />
      )}
    </div>
  )
}
