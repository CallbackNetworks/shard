import { useId } from 'react'
import { climbShape } from '../../utils/goalOutlook'
import { softLine } from '../../utils/softLine'
import { isLate } from './words'

/** The fills every climb shares. Mounted once by the page. */
export function ClimbDefs() {
  return (
    <svg aria-hidden="true" style={{ position: 'absolute', width: 0, height: 0 }}>
      <defs>
        <linearGradient id="goal-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sc-top, #fff)" stopOpacity=".3" />
          <stop offset="1" stopColor="var(--sc-top, #fff)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="goal-ahead" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <mask id="goal-right" maskContentUnits="objectBoundingBox">
          <rect width="1" height="1" fill="url(#goal-ahead)" />
        </mask>
      </defs>
    </svg>
  )
}

/**
 * A goal's climb (ADR-0181): height is how much of it is done, across is time.
 *
 * One mark means one thing. The solid line is work done and the face under it fades
 * down. From today a dashed line runs at the pace of the last weeks, over a fainter face
 * that thins out the further ahead it reaches, because that part is a guess. The filled
 * square is where the pace lands, with the range it could fall in; the hollow one is the
 * goal's date. Orange is only ever a date that has passed.
 */
export default function GoalClimb({ goal, x, height, now }) {
  const id = `goal-guess-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const q = climbShape(goal, x, height, now)
  const line = softLine(q.line)
  const ink = isLate(goal) ? 'var(--late)' : 'var(--ink)'
  const square = (cx, fill, stroke) => (
    <rect x={Math.round(cx) - 3.5} y={q.top - 3.5} width="7" height="7" fill={fill} stroke={stroke} shapeRendering="crispEdges" />
  )
  const ahead = q.tx != null && (q.ny < q.base - 0.5 || q.ty < q.ny - 0.5)
  return (
    <g>
      <path d={`M${q.ceiling[0]} ${q.top}H${q.ceiling[1]}`} stroke="var(--sc-top, #fff)" strokeOpacity=".16" shapeRendering="crispEdges" />
      <path d={`${line}V${q.base}H${q.line[0][0].toFixed(1)}Z`} fill="url(#goal-fade)" />
      <path d={line} fill="none" stroke="var(--ink)" strokeWidth="1.25" />
      {ahead && (
        <>
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1={q.ny} x2="0" y2={Math.max(q.base, q.ny + 1)}>
              <stop offset="0" stopColor="var(--sc-top, #fff)" stopOpacity=".15" />
              <stop offset="1" stopColor="var(--sc-top, #fff)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`M${q.nx} ${q.ny}L${q.tx} ${q.ty}V${q.base}H${q.nx}Z`} fill={`url(#${id})`} mask="url(#goal-right)" />
        </>
      )}
      {q.tx != null && <path d={`M${q.nx} ${q.ny}L${q.tx} ${q.ty}`} stroke="var(--soft)" strokeDasharray="3 3" />}
      {q.at != null && !q.one && (
        <>
          <path d={`M${q.lo} ${q.top}H${q.hi}M${q.lo} ${q.top - 3}v6M${q.hi} ${q.top - 3}v6`} stroke={ink} strokeOpacity=".7" shapeRendering="crispEdges" />
          {square(q.at, ink)}
        </>
      )}
      {q.due != null && square(q.due, 'var(--sc-bg, #0b0c0e)', ink)}
      {q.due != null && q.one && <rect x={Math.round(q.due) - 1.5} y={q.top - 1.5} width="3" height="3" fill="var(--ink)" />}
    </g>
  )
}
