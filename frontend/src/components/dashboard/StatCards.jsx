import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { stillNow } from '../../hooks/useStillMotion'
import { useTranslation } from 'react-i18next'
import { DARK, PRIORITY, STATUS_COLOR } from '../../constants/theme'
import s from '../../pages/Dashboard.module.css'

function CountUpValue({ value }) {
  // Under reduced motion the number is simply there (ADR-0174); counting up was
  // the one animation on the page that no motion setting reached.
  const [shown, setShown] = useState(() => (stillNow() ? value : 0))

  useEffect(() => {
    if (stillNow()) { setShown(value); return undefined }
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
export default function StatCards({ metrics }) {
  const { t } = useTranslation()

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
    },
  ]

  return (
    <div className={s.statCardsGrid}>
      {cards.map((card, idx) => (
        // A link (ADR-0174): it can be opened in a new tab, which a button calling
        // navigate() could not, and it is still reachable by Tab like the button was.
        <Link
          key={card.key}
          to={card.to}
          data-stat={card.key}
          title={t('dashboard.statCardHint', { label: card.label })}
          className={`${s.statCard} ${s.statCardLink}`}
          style={{ animationDelay: `${idx * 0.06}s` }}
        >
          <span className={s.statCardLabel}>{card.label}</span>
          <span className={s.statCardValue} style={{ color: card.color }}>
            <CountUpValue value={card.value} />
          </span>
        </Link>
      ))}
    </div>
  )
}
