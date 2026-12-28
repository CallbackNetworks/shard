import { WEEKS } from '../../utils/projectWeeks'
import { softLayers, softLine } from '../../utils/softLine'
import s from './ProjectWeeks.module.css'

const TALL = 20
/** On a half pixel, so the ground is one crisp row of them. */
const FLOOR = TALL + 3.5
/** A week with anything in it never lies flat, however busy another project is. */
const LEAST = 2.5

/**
 * One project's weeks as a line, and under it the days that make each of them up
 * (ADR-0197): a layer is as thick as what its day brought, so many even layers are a week
 * worked through and an empty hill is everything on a single day. A week without an update
 * is the ground and nothing else.
 */
export default function WeekLayers({ row, most, width, at }) {
  const x = week => (week + 0.5) / WEEKS * width
  const tall = row.weeks.map(n => n && Math.max(LEAST, n / most * TALL))
  // A week's days share its height, so they fill it whole at the least height too.
  const points = layer => {
    const line = layer.map((n, week) => [x(week), FLOOR - (n && n / row.weeks[week] * tall[week])])
    return [[0, line[0][1]], ...line, [width, line.at(-1)[1]]]
  }
  const [line, ...days] = softLayers([...row.layers].reverse().map(points), FLOOR)
  const read = at != null && row.weeks[at] > 0, top = read && FLOOR - tall[at]
  return (
    <svg className={s.layers} viewBox={`0 0 ${width || 1} ${FLOOR + 0.5}`} height={FLOOR + 0.5} aria-hidden="true" data-held={at == null ? undefined : ''}>
      <path d={`${softLine(points(row.weeks))}V${FLOOR}H0Z`} className={s.fill} />
      <path d={`M0 ${FLOOR}H${width}`} className={s.ground} />
      <path d={days.join('')} className={s.day} />
      <path d={line} className={s.line} />
      {read && (
        <>
          <path d={`M${x(at)} ${top}V${FLOOR}`} className={s.reading} />
          <rect x={x(at) - 3} y={top - 3} width="6" height="6" className={s.point} />
        </>
      )}
    </svg>
  )
}
