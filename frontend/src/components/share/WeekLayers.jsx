import { clearLayers, softLayers, softLine } from '../../utils/softLine'
import s from './ProjectWeeks.module.css'

/** How high an update stands, while the busiest week of all is between `LOW` and `MOST`. */
const EACH = 2
/** The room a row has at the least, which the busiest week fills, and the highest it goes. */
const LOW = 20, MOST = 56
/** Two lines nearer than this are one grey band on an ordinary screen. */
const APART = 2
/** A week with anything in it never lies flat, however busy another project is. */
const LEAST = 2.5

/**
 * One project's weeks as a line, and under it the days that make each of them up
 * (ADR-0197): a layer is as thick as what its day brought, so many even layers are a week
 * worked through, and a high hill without any is everything on a single day. A day too thin
 * for a line of its own shares the layer above it, so a low hill may be several. A week
 * without an update is the ground and nothing else. All rows are on one scale, so a busy
 * project's is the taller one.
 */
export default function WeekLayers({ row, most, width, at }) {
  const x = week => (week + 0.5) / row.weeks.length * width
  const scale = Math.min(MOST, Math.max(LOW, most * EACH)) / most
  const tall = row.weeks.map(n => n && Math.max(LEAST, n * scale))
  // On a half pixel, so the ground is one crisp row of them.
  const floor = Math.ceil(Math.max(LOW, ...tall)) + 3.5
  // A week's days share its height, so they fill it whole at the least height too.
  const points = layer => {
    const line = layer.map((n, week) => [x(week), floor - (n && n / row.weeks[week] * tall[week])])
    return [[0, line[0][1]], ...line, [width, line.at(-1)[1]]]
  }
  const [line, ...days] = softLayers(clearLayers([...row.layers].reverse().map(points), floor, APART), floor)
  const read = at != null && row.weeks[at] > 0, top = read && floor - tall[at]
  return (
    <svg className={s.layers} viewBox={`0 0 ${width || 1} ${floor + 0.5}`} height={floor + 0.5} aria-hidden="true" data-held={at == null ? undefined : ''}>
      <path d={`${softLine(points(row.weeks))}V${floor}H0Z`} className={s.fill} />
      <path d={`M0 ${floor}H${width}`} className={s.ground} />
      <path d={days.join('')} className={s.day} />
      <path d={line} className={s.line} />
      {read && (
        <>
          <path d={`M${x(at)} ${top}V${floor}`} className={s.reading} />
          <rect x={x(at) - 3} y={top - 3} width="6" height="6" className={s.point} />
        </>
      )}
    </svg>
  )
}
