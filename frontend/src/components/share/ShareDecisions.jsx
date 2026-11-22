import { useState } from 'react'
import { GitMerge, Link2 } from 'lucide-react'
import { DECISION_STATUS_COLORS as STATUS_COLORS } from '../../constants/theme'
import { buildDecisionLineages } from '../../utils/decisionRoom'
import { decisionDegree } from '../../utils/decisionGraph'
import ShareDecisionGraph, { focusSubset } from './ShareDecisionGraph'
import s from './ShareDecisions.module.css'

const RETIRED = new Set(['deprecated', 'superseded'])
// The order a reader wants them in: what holds, what is open, what no longer holds.
const ORDER = ['accepted', 'proposed', 'deprecated', 'superseded']
const SUMMARY = 140
const AUTO_FOCUS = 15

const statusOf = d => d.decision_status || 'proposed'
const styleOf = status => STATUS_COLORS[status] || STATUS_COLORS.deprecated
const rank = status => {
  const i = ORDER.indexOf(status)
  return i === -1 ? ORDER.length : i
}

/** The share payload states decisions per project; a visitor reads them as one list. */
function flatten(projects) {
  const out = []
  for (const p of projects) {
    for (const d of p.decisions || []) out.push({ ...d, project_id: p.id, project_name: p.name })
  }
  return out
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
        <span className={s.chip} style={{ background: style.bg, color: style.color, border: style.border }}>{status}</span>
        {expandable && <span className={s.chevron}>{open ? '−' : '+'}</span>}
      </button>

      {!open && summary && <div className={s.summary}>{summary}</div>}
      {open && body && <Body text={body} />}

      {(decision.supersedes?.length > 0 || decision.superseded_by?.length > 0 || (open && decision.governs?.length > 0)) && (
        <div className={s.relations}>
          {decision.supersedes?.map(n => (
            <span key={`s${n.id}`} className={s.relation}><GitMerge size={10} /> replaces {n.title}</span>
          ))}
          {decision.superseded_by?.map(n => (
            <span key={`b${n.id}`} className={s.relation}><GitMerge size={10} /> replaced by {n.title}</span>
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
 * The whole set at a glance, in the decision room's own terms: a count per status
 * (each one a filter), then a row per project with how much of it is settled. Text
 * and one thin line — no swatch per record.
 */
function Ledger({ groups, counts, filter, onFilter, focus, onFocus }) {
  const statuses = ORDER.filter(k => counts[k]).concat(Object.keys(counts).filter(k => !ORDER.includes(k)))

  return (
    <div className={s.ledger}>
      <div className={s.stats}>
        {statuses.map(k => (
          <button
            key={k}
            type="button"
            className={s.stat}
            aria-pressed={filter === k}
            onClick={() => onFilter(filter === k ? null : k)}
          >
            <b>{counts[k]}</b>
            <span><i style={{ background: styleOf(k).color }} />{k}</span>
          </button>
        ))}
      </div>

      {groups.length > 1 && (
        <div className={s.rows}>
          {groups.map(([name, items]) => {
            const n = k => items.filter(d => statusOf(d) === k).length
            const pct = k => `${(n(k) / items.length) * 100}%`
            return (
              <button
                key={name}
                type="button"
                className={s.ledgerRow}
                aria-pressed={focus === items[0].project_id}
                onClick={() => onFocus(focus === items[0].project_id ? null : items[0].project_id)}
              >
                <span className={s.ledgerName}>
                  <i />{name}
                </span>
                <span className={s.ledgerCount}>
                  {n('accepted') > 0 && <><b>{n('accepted')}</b> accepted · </>}
                  {n('proposed') > 0 && <><b>{n('proposed')}</b> open · </>}
                  {items.length}
                </span>
                {/* What is settled, what is open; the rest of the line is what no longer holds. */}
                <span className={s.line} aria-hidden="true">
                  <span style={{ width: pct('accepted'), background: styleOf('accepted').color }} />
                  <span style={{ width: pct('proposed'), background: styleOf('proposed').color, opacity: 0.55 }} />
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function ShareDecisions({ projects = [] }) {
  const [filter, setFilter] = useState(null)
  const [openIds, setOpenIds] = useState(() => new Set())
  const [selectedId, setSelectedId] = useState(null)
  // A project picked in the ledger: the graph and the list narrow to it (the page's
  // stand-in for the app's focus, which a visitor does not have).
  // `undefined` until the visitor chooses, so the page can pick for them; `null` is an
  // explicit "show all".
  const [focus, setFocus] = useState(undefined)
  const decisions = flatten(projects)
  if (decisions.length === 0) return null

  const counts = decisions.reduce((acc, d) => {
    acc[statusOf(d)] = (acc[statusOf(d)] || 0) + 1
    return acc
  }, {})

  // Grouped by project only when there is more than one, same rule the dashboard uses
  // for its own headings (ADR-0094): a single group is a heading that says nothing.
  const multi = new Set(decisions.map(d => d.project_id)).size > 1
  const groups = multi
    ? Object.entries(
      decisions.reduce((acc, d) => {
        (acc[d.project_name] ||= []).push(d)
        return acc
      }, {})
    )
    : [[null, decisions]]

  const projectMap = Object.fromEntries(projects.map(p => [p.id, p.name]))
  // A graph of more than AUTO_FOCUS linked records is the crowd nobody can read a chain
  // out of, so until the visitor picks, it opens on the project whose decisions moved
  // most recently.
  const linkedAll = decisions.filter(d => decisionDegree(d) > 0)
  const autoFocus = focus === undefined && multi && linkedAll.length > AUTO_FOCUS
    ? linkedAll.reduce((best, d) => (!best || (d.created_at || '') > (best.created_at || '') ? d : best), null).project_id
    : null
  const effective = focus === undefined ? autoFocus : focus
  const { shown, outside, omitted } = focusSubset(decisions, effective)
  const own = effective ? decisions.filter(d => d.project_id === effective) : decisions
  const linked = own.filter(d => decisionDegree(d) > 0).length
  const selected = decisions.find(d => d.id === selectedId)
  const visibleGroups = effective ? groups.filter(([, items]) => items[0].project_id === effective) : groups

  const toggle = id => setOpenIds(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <span className={s.title}>Decisions</span>
        <span className={s.count}>{decisions.length}</span>
      </div>
      <div className={s.blurb}>Why the work is shaped the way it is.</div>

      <Ledger
        groups={groups.filter(([name]) => name)}
        counts={counts}
        filter={filter}
        onFilter={setFilter}
        focus={effective}
        onFocus={id => { setFocus(id); setSelectedId(null) }}
      />

      {/* The owner's decision graph (ADR-0128), read-only and drawn as text: what rests
          on what, what contradicts what, what it decides. */}
      {linked > 0 ? (
        <div className={s.graph}>
          <div className={s.graphHead}>
            Relations<b>{linked}</b>
            <span>
              {effective
                ? [
                    `of ${own.length} in ${projectMap[effective]} are linked`,
                    autoFocus && 'opened on the most recent activity',
                    outside.size > 0 && `${outside.size} from other projects shown faded`,
                    omitted > 0 && `${omitted} elsewhere left out`,
                  ].filter(Boolean).join(' · ')
                : `of ${decisions.length} decisions are linked${groups.length > 1 ? ' · pick a project above to focus on it' : ''}`}
            </span>
            {effective && <button type="button" className={s.clearFocus} onClick={() => setFocus(null)}>Show all</button>}
          </div>
          <ShareDecisionGraph
            decisions={shown}
            outside={outside}
            focused={!!effective}
            selectedId={selectedId}
            onSelect={id => setSelectedId(prev => (prev === id ? null : id))}
            projectMap={projectMap}
          />
          {selected && (
            <div className={s.selected}>
              <DecisionCard decision={selected} open onToggle={() => setSelectedId(null)} />
            </div>
          )}
        </div>
      ) : (
        <div className={s.noRelations}>
          None of these {own.length} decisions{effective ? ` in ${projectMap[effective]}` : ''} is linked yet — to another decision or to the work it decides.
        </div>
      )}

      {visibleGroups.map(([name, items]) => {
        // One lineage builder for both the owner's page and this one, so a chain is
        // drawn the same way on each (ADR-0118). A lineage is ranked by its head: the
        // record that currently stands for the chain.
        const lineages = buildDecisionLineages(items)
          .filter(l => !filter || l.chain.some(({ decision }) => statusOf(decision) === filter))
          .sort((a, b) => rank(statusOf(a.head)) - rank(statusOf(b.head)))
        if (lineages.length === 0) return null
        return (
          <div key={name || '_all'} className={s.group}>
            {name && <div className={s.groupLabel}>{name}<span>{items.length}</span></div>}
            {lineages.map(lineage => (
              <div key={lineage.id} className={s.group}>
                {lineage.chain.map(({ decision, depth }) => (
                  <div key={decision.id} className={s.row} data-depth={depth} style={{ '--depth': depth }}>
                    {depth > 0 && <div className={s.replacedBy}>replaced by the decision above</div>}
                    <DecisionCard decision={decision} open={openIds.has(decision.id)} onToggle={() => toggle(decision.id)} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
