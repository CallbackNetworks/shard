import { useMemo, useState } from 'react'
import DecisionLog from '../decisions/DecisionLog'
import { isSettled, orderDecisions } from '../../utils/decisionLanes'
import { useShareT } from './shareLang'
import s from './ShareDecisions.module.css'

// Rows drawn before "show all": enough to read, short of a wall.
const LIMIT = 40

// Records are written as ADR-shaped Markdown. Headings and bullets are the only
// structure they use, so those are the only two drawn; the rest stays text.
function Body({ text }) {
  return text.split('\n').map((line, i) => {
    const said = line.trim()
    if (!said) return null
    if (said.startsWith('#')) return <h4 key={i}>{said.replace(/^#+\s*/, '')}</h4>
    if (/^[-*]\s+/.test(said)) return <p key={i} className={s.bullet}>{said.replace(/^[-*]\s+/, '')}</p>
    return <p key={i}>{line}</p>
  })
}

/**
 * Why the work is shaped the way it is: the owner's own decision log, read-only, with
 * the same lines down the side saying what replaced what (ADR-0176, ADR-0178).
 */
export default function ShareDecisions({ projects = [] }) {
  const { t } = useShareT()
  const [tab, setTab] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [all, setAll] = useState(false)
  const { ordered, settled, waiting } = useMemo(() => {
    const ordered = orderDecisions(projects.flatMap(p => (p.decisions || []).map(d => ({ ...d, project_id: p.id }))))
    return { ordered, settled: ordered.filter(isSettled), waiting: ordered.filter(d => !isSettled(d)) }
  }, [projects])
  // One project's name on every row says nothing the page has not already said.
  const projectMap = useMemo(() => Object.fromEntries(projects.map(p => [p.id, projects.length > 1 ? p.name : ''])), [projects])
  if (!ordered.length) return null

  const shown = tab || (settled.length ? 'history' : 'waiting')
  const list = shown === 'history' ? settled : waiting
  const go = key => { setTab(key); setOpenId(null); setAll(false) }
  const jump = (id) => {
    const target = ordered.find(d => d.id === id)
    if (!target) return
    setTab(isSettled(target) ? 'history' : 'waiting')
    setAll(true)
    setOpenId(id)
    setTimeout(() => document.getElementById(`decision-${id}`)?.scrollIntoView?.({ block: 'center' }), 0)
  }
  const relation = (label, refs) => refs?.length > 0 && <p className={s.relation}>{label} {refs.map(r => r.title).join(t('scene.comma'))}</p>

  return (
    <div>
      <div className={s.tabs}>
        {[['history', t('decisions.tabHistory'), settled.length], ['waiting', t('decisions.tabWaiting'), waiting.length]].filter(x => x[2]).map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={shown === key} onClick={() => go(key)}>{label} <span>{count}</span></button>
        ))}
      </div>
      <DecisionLog
        key={shown}
        decisions={all ? list : list.slice(0, LIMIT)}
        variant={shown === 'history' ? 'history' : 'open'}
        projectMap={projectMap}
        openId={openId}
        onToggle={id => setOpenId(prev => (prev === id ? null : id))}
        onJump={jump}
        renderOpen={d => (
          <div className={s.body} data-ask={`decision:${d.name}`}>
            <Body text={d.description || ''} />
            {relation(t('share.decisions.decides'), d.governs)}
            {relation(t('share.decisions.restsOn'), d.requires)}
            {relation(t('share.decisions.heldUpBy'), d.required_by)}
            {relation(t('share.decisions.contradicts'), d.conflicts_with)}
          </div>
        )}
      />
      {!all && list.length > LIMIT && (
        <button type="button" className={s.more} onClick={() => setAll(true)}>{t('share.decisions.showAll', { count: list.length })}</button>
      )}
    </div>
  )
}
