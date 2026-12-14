import { useState } from 'react'
import { GitMerge, Link2 } from 'lucide-react'
import { DECISION_STATUS_COLORS as STATUS_COLORS } from '../../constants/theme'
import { buildDecisionLineages } from '../../utils/decisionRoom'
import { decisionDegree } from '../../utils/decisionGraph'
import ShareDecisionGraph, { statusLabel } from './ShareDecisionGraph'
import { useShareT } from './shareLang'
import s from './ShareDecisions.module.css'

const RETIRED = new Set(['deprecated', 'superseded'])
// The order a reader wants them in: what holds, what is open, what no longer holds.
const ORDER = ['accepted', 'proposed', 'deprecated', 'superseded']
const SUMMARY = 140
// Lineages listed before "show all": the graph above already draws every linked one,
// so the list is for reading a record, not for taking in the whole set.
const LIST_LIMIT = 8

const statusOf = d => d.decision_status || 'proposed'
const styleOf = status => STATUS_COLORS[status] || STATUS_COLORS.deprecated
const rank = status => {
  const i = ORDER.indexOf(status)
  return i === -1 ? ORDER.length : i
}

/** The share payload states decisions per project; a visitor reads them as one list. */
function flatten(projects) {
  return projects.flatMap(p => p.decisions || [])
}

/** The first line of a record that is prose rather than a Markdown heading. */
export function summaryOf(body = '') {
  const line = body.split('\n').map(l => l.trim()).find(l => l && !l.startsWith('#')) || ''
  const text = line.replace(/^[-*]\s+/, '')
  return text.length > SUMMARY ? `${text.slice(0, SUMMARY)}…` : text
}

// Records are written as ADR-shaped Markdown. Headings and bullets are the only
// structure they use, so those are the only two drawn; the rest stays text.
function Body({ text }) {
  return (
    <div className={s.body}>
      {text.split('\n').map((line, i) => {
        const t = line.trim()
        if (!t) return <div key={i} className={s.gap} />
        if (t.startsWith('#')) return <div key={i} className={s.bodyHeading}>{t.replace(/^#+\s*/, '')}</div>
        if (/^[-*]\s+/.test(t)) return <div key={i} className={s.bullet}>{t.replace(/^[-*]\s+/, '')}</div>
        return <div key={i}>{line}</div>
      })}
    </div>
  )
}

function DecisionCard({ decision, open, onToggle }) {
  const { t } = useShareT()
  const status = statusOf(decision)
  const style = styleOf(status)
  const body = decision.description || ''
  const summary = summaryOf(body)
  const expandable = body.trim() !== summary || decision.governs?.length > 0

  return (
    <div id={`share-decision-${decision.id}`} className={`${s.card} ${RETIRED.has(status) ? s.retired : ''}`} style={{ '--status': style.color }}>
      <button type="button" className={s.titleRow} onClick={onToggle} aria-expanded={open}>
        <span className={s.name}>
          <span className={RETIRED.has(status) ? s.struck : undefined}>{decision.name}</span>
        </span>
        {decision.governs?.length > 0 && <span className={s.meta}><Link2 size={10} /> {decision.governs.length}</span>}
        <span className={s.chip} style={{ background: style.bg, color: style.color, border: style.border }}>{statusLabel(status, t)}</span>
        {expandable && <span className={s.chevron}>{open ? '−' : '+'}</span>}
      </button>

      {!open && summary && <div className={s.summary}>{summary}</div>}
      {open && body && <Body text={body} />}

      {(decision.supersedes?.length > 0 || decision.superseded_by?.length > 0 || (open && decision.governs?.length > 0)) && (
        <div className={s.relations}>
          {decision.supersedes?.map(n => (
            <span key={`s${n.id}`} className={s.relation}><GitMerge size={10} /> {t('share.decisions.replaces', { title: n.title })}</span>
          ))}
          {decision.superseded_by?.map(n => (
            <span key={`b${n.id}`} className={s.relation}><GitMerge size={10} /> {t('share.decisions.replacedBy', { title: n.title })}</span>
          ))}
          {open && decision.governs?.map(n => (
            <span key={`g${n.id}`} className={s.relation}><Link2 size={10} /> {n.title}</span>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * The whole set at a glance, in the decision room's own terms: a count per status,
 * each one a filter. Text and one thin line — no swatch per record.
 */
function Ledger({ counts, filter, onFilter }) {
  const { t } = useShareT()
  const statuses = ORDER.filter(k => counts[k]).concat(Object.keys(counts).filter(k => !ORDER.includes(k)))

  return (
    <div className={s.ledger}>
      <div className={s.stats}>
        {statuses.map(k => (
          <button
            key={k}
            type="button"
            className={s.stat}
            style={{ '--status': styleOf(k).color }}
            aria-pressed={filter === k}
            onClick={() => onFilter(filter === k ? null : k)}
          >
            <b>{counts[k]}</b>
            <span>{statusLabel(k, t)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// Projects are not drawn in this section for now: no per-project rows, headings or
// focus. The records read as one set, and the graph lays out every chain.
export default function ShareDecisions({ projects = [] }) {
  const { t } = useShareT()
  const [filter, setFilter] = useState(null)
  const [openIds, setOpenIds] = useState(() => new Set())
  const [selectedId, setSelectedId] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const decisions = flatten(projects)
  if (decisions.length === 0) return null

  const counts = decisions.reduce((acc, d) => {
    acc[statusOf(d)] = (acc[statusOf(d)] || 0) + 1
    return acc
  }, {})

  const linked = decisions.filter(d => decisionDegree(d) > 0).length
  const selected = decisions.find(d => d.id === selectedId)
  // One lineage builder for both the owner's page and this one, so a chain is drawn the
  // same way on each (ADR-0118). A lineage is ranked by its head: the record that
  // currently stands for the chain.
  const lineages = buildDecisionLineages(decisions)
    .filter(l => !filter || l.chain.some(({ decision }) => statusOf(decision) === filter))
    .sort((a, b) => rank(statusOf(a.head)) - rank(statusOf(b.head)))

  const toggle = id => setOpenIds(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  return (
    <div className={s.wrap}>
      <Ledger counts={counts} filter={filter} onFilter={setFilter} />

      {/* The owner's decision graph (ADR-0128), read-only and drawn as text: what rests
          on what, what contradicts what, what it decides. */}
      {linked > 0 ? (
        <div className={s.graph}>
          <div className={s.graphHead}>
            {t('share.decisions.relations')}<b>{linked}</b>
            <span>{t('share.decisions.linkedOf', { count: decisions.length })}</span>
          </div>
          <ShareDecisionGraph
            decisions={decisions}
            selectedId={selectedId}
            onSelect={id => setSelectedId(prev => (prev === id ? null : id))}
          />
          {selected && (
            <div className={s.selected}>
              <DecisionCard decision={selected} open onToggle={() => setSelectedId(null)} />
            </div>
          )}
        </div>
      ) : (
        <div className={s.noRelations}>
          {t('share.decisions.noneLinked', { count: decisions.length })}
        </div>
      )}

      {lineages.length > 0 && (
        <div className={s.group}>
          {(showAll ? lineages : lineages.slice(0, LIST_LIMIT)).map(lineage => (
            <div key={lineage.id} className={s.group}>
              {lineage.chain.map(({ decision, depth }) => (
                <div key={decision.id} className={s.row} data-depth={depth} style={{ '--depth': depth }}>
                  {depth > 0 && <div className={s.replacedBy}>{t('share.decisions.replacedByAbove')}</div>}
                  <DecisionCard decision={decision} open={openIds.has(decision.id)} onToggle={() => toggle(decision.id)} />
                </div>
              ))}
            </div>
          ))}
          {lineages.length > LIST_LIMIT && (
            <button type="button" className="kt-share-show-more" onClick={() => setShowAll(v => !v)}>
              {showAll ? t('share.decisions.showLess') : t('share.decisions.showAll', { count: lineages.length })}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
