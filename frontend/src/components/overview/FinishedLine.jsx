import { useId } from 'react'
import { useTranslation } from 'react-i18next'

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
  const points = [[0, BASE]]
  let k = 0
  days.forEach((n, i) => {
    if (!n) return
    const x = (i + 0.5) / days.length * W
    points.push([x, y(k)])
    k += n
    points.push([x, y(k)])
  })
  points.push([W, y(k)])
  const line = points.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('')
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('overview.finishedIn', { count: total })}>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1={y(k)} x2="0" y2={BASE}>
          <stop stopColor="#eceeef" stopOpacity=".3" />
          <stop offset="1" stopColor="#eceeef" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${W} ${BASE}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="var(--ink)" strokeWidth="1.25" strokeLinejoin="round" />
    </svg>
  )
}
