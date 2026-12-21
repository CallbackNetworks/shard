import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { BRAND, STATUS_MAP, DARK } from '../../constants/theme'
import s from '../../pages/Dashboard.module.css'
import { nodeHref } from '../../utils/nodeHref'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'

/* ── Shimmer progress bar ─────────────────────────────────────────── */
function GlowBar({ done, inProgress, failed, total }) {
  if (total === 0) return (
    <div className={s.glowBarEmpty} />
  )
  const pDone = (done / total) * 100
  const pProg = (inProgress / total) * 100
  const pFail = (failed / total) * 100
  return (
    <div className={s.glowBarTrack}>
      <div className={s.glowBarInner}>
        {pDone > 0 && (
          <div className={s.glowBarDone} style={{
            width: `${pDone}%`,
            background: STATUS_MAP.done.color,
          }}>
            <div className={s.glowBarShimmer} />
          </div>
        )}
        {pProg > 0 && <div className={s.glowBarProgress} style={{ width: `${pProg}%`, background: STATUS_MAP.in_progress.color }} />}
        {pFail > 0 && <div className={s.glowBarFailed} style={{ width: `${pFail}%`, background: STATUS_MAP.failed.color }} />}
      </div>
    </div>
  )
}

/* ── Project card ─────────────────────────────────────────────────── */
/**
 * The letter on a card's square: the first letter or digit of the name, not its
 * first character — "[DEMO] Payments" drew a "[" (ADR-0173).
 */
export function monogram(name = '') {
  const m = String(name).match(/[\p{L}\p{N}]/u)
  return (m ? m[0] : '?').toUpperCase()
}

export default function ProjectCard({ project, owners = [], showOwners = true, onDelete, index }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const typeByKey = useNodeTypeMap()
  const [hovered, setHovered] = useState(false)
  const tasks = project.tasks || []
  const inProgress = tasks.filter(t => t.status === 'in_progress').length
  const failed = tasks.filter(t => t.status === 'failed').length
  const pct = Math.round(project.progress || 0)
  // Own colour first, then whoever owns it (ADR-0074, ADR-0094). ``identities`` only
  // ever held ``owns`` links, so for a project filed under an identity by containment it
  // was empty and the card fell back to the brand colour — the ancestry the dashboard
  // now passes in covers both relations.
  const identColor = project.color || owners[0]?.color || project.identities?.[0]?.color || BRAND

  return (
    <div
      className={`card-hover ${s.projectCard}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => navigate(nodeHref({ id: project.id, type: 'project' }, typeByKey))}
      style={{ animationDelay: `${index * 0.055}s` }}
    >
      {/* Subtle gradient top accent */}
      <div className={s.projectCardAccent} style={{
        background: `linear-gradient(90deg, transparent, ${identColor}66, transparent)`,
      }} />

      {/* Card header */}
      <div className={s.cardHeader}>
        <div className={s.cardAvatar} style={{
          background: `linear-gradient(135deg, ${identColor}cc, ${identColor}66)`,
          boxShadow: `0 0 12px ${identColor}44`,
        }}>
          {monogram(project.name)}
        </div>
        <div className={s.cardInfo}>
          <div className={s.cardTitle}>
            {project.name}
          </div>
          {project.description && (
            <div className={s.cardDescription}>
              {project.description}
            </div>
          )}
          {/* Whose project this is (ADR-0094). Named, not merely tinted — a colour is
              not a label, which is how a wall of 38 cards said nothing about ownership. */}
          {showOwners && owners.length > 0 && (
            <div className={s.cardOwners}>
              {owners.map(o => (
                <span key={o.id} className={s.cardOwner} title={`${o.type_label}: ${o.title}`}>
                  {o.color && <span className={s.groupDot} style={{ background: o.color, width: 6, height: 6 }} />}
                  {o.title}
                </span>
              ))}
            </div>
          )}
        </div>
        <span className={`${s.statusBadge} ${project.status === 'archived' ? s.statusBadgeArchived : s.statusBadgeActive}`}>
          {project.status === 'archived' ? t('archived') : t('active')}
        </span>
      </div>

      {/* Progress bar */}
      <GlowBar total={project.total_tasks} done={project.done_tasks} inProgress={inProgress} failed={failed} />

      {/* Stats row */}
      <div className={s.statsRow}>
        <div className={s.statsLeft}>
          <span className={s.statsDone}>
            ✓ {project.done_tasks}
          </span>
          <span className={s.statsRemaining}>
            ○ {project.total_tasks - project.done_tasks} {t('dashboard.left')}
          </span>
        </div>
        <span className={s.statsPercent} style={{
          color: pct === 100 ? DARK.success : DARK.textMid,
        }}>
          {pct}%
        </span>
        {hovered && (
          <button
            onClick={e => {
              e.stopPropagation()
              if (confirm(`Delete "${project.name}"?`)) onDelete(project.id)
            }}
            className={s.deleteBtn}
          >
            {t('delete')}
          </button>
        )}
      </div>
    </div>
  )
}
