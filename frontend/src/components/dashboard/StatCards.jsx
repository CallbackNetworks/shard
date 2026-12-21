import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { DARK, PRIORITY, STATUS_COLOR } from '../../constants/theme'
import s from '../../pages/Dashboard.module.css'

/* ── Sparkline SVG ────────────────────────────────────────────────── */
function Sparkline({ series, color }) {
  const maxVal = Math.max(...series, 1)
  const last = series.length - 1 || 1
  const points = series.map((v, i) =>
    `${(i / last) * 76 + 2},${22 - (v / maxVal) * 20}`
  ).join(' ')
  return (
    <svg width={80} height={24} className={s.sparkline} aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CountUpValue({ value }) {
  const [shown, setShown] = useState(0)

  useEffect(() => {
    let raf = 0
    const start = performance.now()
    const duration = 620
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(value * eased))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])

  return shown
}

/* ── Summary stat cards ───────────────────────────────────────────── */
/**
 * The four numbers at the top of the Overview (ADR-0147 → ADR-0173).
 *
 * Each is a question about today with an answer one click away — the card is a
 * link to `?tab=tasks&only=<slice>`, and every slice applies the predicate the
 * count was made with, because both come from `deriveCommandCenter`. Before
 * ADR-0173 the cards were "total tasks" and "completion rate" (how much there is,
 * not what to do — and both live on the Progress tab) beside a "completed today"
 * read from activity text that disagreed with the lane under it.
 *
 * Colour follows ADR-0088: overdue is urgency (the priority family), failed and
 * done are states (the status family), and a zero is never coloured — a red 0
 * says something is wrong when nothing is.
 *
 * A card whose number is zero keeps its target. Landing on an empty list is a real
 * answer to "what is overdue", and a card that silently stops responding at zero is
 * the more confusing of the two.
 */
export default function StatCards({ metrics, completions = [] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const cards = [
    {
      key: 'overdue',
      label: t('dashboard.overdueCount'),
      value: metrics.overdue,
      color: metrics.overdue > 0 ? PRIORITY.high.color : DARK.text,
      to: '?tab=tasks&only=overdue',
    },
    {
      key: 'failed',
      label: t('failed'),
      value: metrics.failed,
      color: metrics.failed > 0 ? STATUS_COLOR.failed : DARK.text,
      to: '?tab=tasks&only=failed',
    },
    {
      key: 'dueSoon',
      label: t('dashboard.dueThisWeek'),
      value: metrics.dueSoon,
      color: DARK.text,
      to: '?tab=tasks&only=due_week',
    },
    {
      key: 'doneToday',
      label: t('dashboard.doneToday'),
      value: metrics.doneToday,
      color: metrics.doneToday > 0 ? STATUS_COLOR.done : DARK.text,
      to: '?tab=tasks&only=done_today',
      sparkline: true,
    },
  ]

  return (
    <div className={s.statCardsGrid}>
      {cards.map((card, idx) => (
        // A button, not a <div onClick>: four of the page's most obvious targets
        // sitting above the fold, and as divs none of them was reachable by Tab.
        <button
          type="button"
          key={card.key}
          data-stat={card.key}
          onClick={() => navigate(card.to)}
          title={t('dashboard.statCardHint', { label: card.label })}
          className={`${s.statCard} ${s.statCardLink}`}
          style={{ animationDelay: `${idx * 0.06}s` }}
        >
          <div className={s.statCardLabel}>{card.label}</div>
          <div className={s.statCardValue} style={{ color: card.color }}>
            <CountUpValue value={card.value} />
          </div>
          {card.sparkline && completions.length > 0 && (
            <Sparkline series={completions} color={STATUS_COLOR.done} />
          )}
        </button>
      ))}
    </div>
  )
}
