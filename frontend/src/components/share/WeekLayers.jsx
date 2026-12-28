import { WEEKS } from '../../utils/projectWeeks'
import { softLayers } from '../../utils/softLine'
import s from './ProjectWeeks.module.css'

const TALL = 28
const FLOOR = TALL + 3
/** A week with anything in it never lies flat, however busy another project is. */
const LEAST = 2.5

/**
 * One project's weeks as a line, and under it the seven days that make it up (ADR-0197):
 * each layer is as thick as what its day brought, so many even layers are a week worked
 * through and one wide gap is everything on a single day.
 */
export default function WeekLayers({ row, most, width, at }) {
  const y = n => FLOOR - (n ? Math.max(LEAST, n / most * TALL) : 0)
  const x = week => (week + 0.5) / WEEKS * width
  const points = weeks => [[0, y(weeks[0])], ...weeks.map((n, i) => [x(i), y(n)]), [width, y(weeks.at(-1))]]
  const [line, ...days] = softLayers([...row.layers].reverse().map(points))
  // A day that brought nothing in any week would only draw its neighbour again.
  const under = [...new Set(days)].filter(d => d !== line)
  const read = at != null && row.weeks[at] > 0
  return (
    <svg className={s.layers} viewBox={`0 0 ${width || 1} ${FLOOR + 1}`} height={FLOOR + 1} aria-hidden="true" data-held={at == null ? undefined : ''}>
      <path d={`${line}V${FLOOR}H0Z`} className={s.fill} />
      <path d={`M0 ${FLOOR + 0.5}H${width}`} className={s.ground} />
      {under.map(d => <path key={d} d={d} className={s.day} />)}
      <path d={line} className={s.line} />
      {read && (
        <>
          <path d={`M${x(at)} ${y(row.weeks[at])}V${FLOOR}`} className={s.reading} />
          <rect x={x(at) - 3} y={y(row.weeks[at]) - 3} width="6" height="6" className={s.point} />
        </>
      )}
    </svg>
  )
}
