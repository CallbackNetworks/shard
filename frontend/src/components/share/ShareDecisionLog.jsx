import { useMemo } from 'react'
import { DECISION_STATUS_COLORS as STATUS_COLORS } from '../../constants/theme'
import { relativeTime } from './utils'
import s from './ShareDecisionLog.module.css'
import { useShareT } from './shareLang'

const MAX_OPEN = 4
const time = d => (d.created_at ? new Date(d.created_at).getTime() : 0)
const RETIRED = new Set(['superseded', 'deprecated'])

/**
 * Decisions, read rather than drawn. A decision is a sentence, and almost all of them
 * stand alone — so a picture of them is either empty or illegible, and four attempts
 * at one were both. What a visitor wants is three things, and each is a short answer:
 * what changed (a decision that replaced an earlier one, newest first, with what it
 * replaced struck through beside it), what is still open (proposed, not yet accepted),
 * and how much is simply settled (one mark per decision nobody has had to revisit).
 */
export function readDecisions(projects) {
  const all = projects.flatMap(p => (p.decisions || []).map(d => ({ ...d, project: p.name })))
  const byId = new Map(all.map(d => [d.id, d]))
  const prior = d => (d.supersedes || []).map(r => byId.get(r.id)).filter(Boolean)
  const history = (d, guard = new Set()) => {
    if (guard.has(d.id)) return []
    guard.add(d.id)
    const longest = prior(d).map(p => [p, ...history(p, guard)]).sort((a, b) => b.length - a.length)[0] || []
    guard.delete(d.id)
    return longest
  }
  const replaced = new Set(all.flatMap(d => prior(d).map(p => p.id)))
  const standing = all.filter(d => !replaced.has(d.id) && !RETIRED.has(d.decision_status))
  const changes = standing
    .filter(d => prior(d).length > 0)
    .map(d => ({ d, was: history(d) }))
    .sort((a, b) => time(b.d) - time(a.d))
  const open = standing.filter(d => d.decision_status === 'proposed').sort((a, b) => time(b) - time(a))
  const settled = standing.filter(d => prior(d).length === 0 && d.decision_status !== 'proposed')
  // The three columns read the decisions that stand; the rest are counted here, so the
  // page's own total can be added up from what it prints.
  const retired = all.filter(d => !replaced.has(d.id) && RETIRED.has(d.decision_status)).length
  return { total: all.length, standing: standing.length, replaced: replaced.size, retired, changes, open, settled }
}

export default function ShareDecisionLog({ projects, onBack, onList, bare = false, listOpen = false }) {
  const { t } = useShareT()
  const { total, standing, replaced, retired, changes, open, settled } = useMemo(() => readDecisions(projects), [projects])
  // As many changes as the one screen holds without scrolling; the rest are a step away.
  const MAX_CHANGES = window.innerHeight >= 880 ? 5 : window.innerHeight >= 820 ? 4 : 3

  return (
    <section className={bare ? `${s.root} ${s.bare}` : s.root} aria-label={t('share.decisionLog.label')}>
      {/* `bare`: the page section this sits in already has the heading. */}
      {!bare && (
        <header className={s.head}>
          <div>
            <h2>{t('share.decisionLog.heading')}</h2>
            <p>{t('share.decisionLog.blurb')}</p>
            <p>{t('share.decisionLog.tally', { total, standing, replaced, retired })}</p>
          </div>
          <div className={s.actions}>
            {onBack && <button type="button" onClick={onBack}>{t('share.decisionLog.backToMap')}</button>}
            {onList && <button type="button" className={s.primary} onClick={onList}>{t('share.decisionLog.readAll', { count: total })}</button>}
          </div>
        </header>
      )}

      <div className={s.body}>
        <div className={s.changes}>
          <h3>{t('share.decisionLog.whatChanged')} <span>{changes.length}</span></h3>
          {changes.length === 0 && <p className={s.none}>{t('share.decisionLog.nothingReplaced')}</p>}
          <ol>
            {changes.slice(0, MAX_CHANGES).map(({ d, was }) => (
              <li key={d.id} data-ask={`decision:${d.name}`}>
                <time>{d.created_at ? relativeTime(d.created_at, t) : ''}</time>
                <div>
                  <b>{d.name}</b>
                  <p>
                    {was.map((w, n) => (
                      <span key={w.id}>{n === 0 ? t('share.decisionLog.replaced') : t('share.decisionLog.andBefore')}<s>{w.name}</s></span>
                    ))}
                  </p>
                  <small>
                    {d.project}
                    {(d.governs || []).length > 0 && ` · ${t('share.decisionLog.decides', { list: d.governs.map(g => g.title).join(', ') })}`}
                  </small>
                </div>
              </li>
            ))}
          </ol>
          {changes.length > MAX_CHANGES && !bare && (
            <button type="button" className={s.more} onClick={onList}>
              {t('share.decisionLog.earlierChanges', { count: changes.length - MAX_CHANGES })}
            </button>
          )}
        </div>

        <aside className={s.side}>
          <div>
            <h3>{t('share.decisionLog.stillOpen')} <span>{open.length}</span></h3>
            {open.length === 0 ? <p className={s.none}>{t('share.decisionLog.nothingOpen')}</p> : (
              <ul>
                {open.slice(0, MAX_OPEN).map(d => <li key={d.id} data-ask={`decision:${d.name}`}>{d.name}</li>)}
                {open.length > MAX_OPEN && <li className={s.none}>{t('share.decisionLog.more', { count: open.length - MAX_OPEN })}</li>}
              </ul>
            )}
          </div>
          <div>
            <h3>{t('share.decisionLog.settled')} <span>{settled.length}</span></h3>
            <p className={s.none}>{t('share.decisionLog.settledHint')}</p>
            <div className={s.marks} role="img" aria-label={t('share.decisionLog.settledLabel', { count: settled.length })}>
              {settled.map(d => (
                <i key={d.id} title={d.name} data-ask={`decision:${d.name}`} style={{ background: STATUS_COLORS[d.decision_status]?.color || 'var(--kt-muted)' }} />
              ))}
            </div>
          </div>
        </aside>
      </div>
      {bare && onList && (
        <button type="button" className={s.all} aria-expanded={listOpen} onClick={onList}>
          {listOpen ? t('share.decisionLog.hideList') : t('share.decisionLog.readAll', { count: total })}
        </button>
      )}
    </section>
  )
}
