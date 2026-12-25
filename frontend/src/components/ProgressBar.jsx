import { STATUS_COLOR } from '../constants/theme'

export default function ProgressBar({ value, height = 6 }) {
  const pct = Math.min(100, Math.max(0, value ?? 0))
  // Never orange: orange means late, and a bar under half is only not far along.
  const color = pct === 100 ? STATUS_COLOR.done : pct > 50 ? STATUS_COLOR.in_progress : 'rgba(var(--kt-ink-rgb), 0.5)'
  return (
    <div className="kt-progress-track" style={{ background: 'rgba(var(--kt-ink-rgb), 0.08)', borderRadius: 0, height, overflow: 'hidden' }}>
      <div className="kt-progress-fill" style={{
        width: `${pct}%`, height: '100%',
        background: color,
        transition: 'width 0.4s ease', borderRadius: 0,
        opacity: pct === 0 ? 0 : 1,
      }} />
    </div>
  )
}
