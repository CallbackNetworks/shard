import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { softLine } from '../../utils/softLine'

const W = 176, H = 28, TOP = 2, BASE = H - 1

/**
 * What a project finished over the last eight weeks, adding up from the left (ADR-0183).
 * Every row is on one scale, so a taller line is more work, and a project that finished
 * nothing has no line at all rather than a flat one.
 */
export default function FinishedLine({ days, most }) {
  const { t } = useTranslation()
  const id = `done-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const total = (days || []).reduce((a, b) => a + b, 0)
  if (!total) return <i />
  const y = k => BASE - (BASE - TOP) * k / most
  // Added up week by week: a day at a time is a staircase at this size.
  const weeks = Math.ceil(days.length / 7)
  let k = 0
  const points = [[0, BASE]]
  for (let i = 1; i <= weeks; i++) {
    k += days.slice((i - 1) * 7, i * 7).reduce((a, b) => a + b, 0)
    points.push([i / weeks * W, y(k)])
  }
  const line = softLine(points)
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('overview.finishedIn', { count: total })}>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1={y(k)} x2="0" y2={BASE}>
          <stop stopColor="var(--sc-ink, #eceeef)" stopOpacity=".3" />
          <stop offset="1" stopColor="var(--sc-ink, #eceeef)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}V${BASE}H0Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="var(--ink)" strokeWidth="1.25" strokeLinejoin="round" />
    </svg>
  )
}
