import { useEffect, useMemo, useRef } from 'react'
import { DAYS, climb, dayHills, markOf, presence, step } from '../../utils/dayHills'
import s from './ProjectWeeks.module.css'

/** Over the highest line, for the square on it. */
const CLEAR = 3
/** Shades a line is drawn in: a stroke has one colour, so it is a stroke for each stretch of one. */
const SHADES = 24

/** Draws `lines` standing on the bottom of a picture `width` by `height`, with week `at` read off. */
function draw(g, { lines, there, width, height, daily, at, ratio, rgb }) {
  const weeks = daily.length / 7
  const ink = alpha => `rgba(${rgb}, ${alpha})`
  const top = lines[DAYS - 1], floor = height - 0.5, held = at != null, read = held && daily.slice(at * 7, at * 7 + 7).some(Boolean)
  const inWeek = x => (read ? 1 - step(0.45, 0.7, Math.abs(x / width * weeks - at - 0.5)) : 0)
  const lit = (alpha, x) => (held ? alpha * (0.5 + 0.6 * inWeek(x)) : alpha)
  // Light comes from the left, as on the mountains: a line is brighter where it climbs.
  // Less so in the week being read, where the brightest is to be the week and not a slope in it.
  const facing = (line, x) => {
    const sun = step(-0.5, 0.5, climb(line, x))
    return sun + (1 - sun) * 0.6 * inWeek(x)
  }
  const stroke = (line, shade) => {
    let last = -1
    for (let x = 0; x < width; x++) {
      const now = Math.round(Math.max(0, Math.min(1, shade(x))) * SHADES)
      if (now !== last) {
        if (last > 0) g.stroke()
        g.beginPath()
        g.moveTo(x, floor - line[x])
        g.strokeStyle = ink(now / SHADES)
        last = now
      }
      g.lineTo(x + 1, floor - line[x + 1])
    }
    if (last > 0) g.stroke()
  }

  g.setTransform(ratio, 0, 0, ratio, 0, 0)
  g.lineJoin = 'round'
  g.lineWidth = 1
  g.strokeStyle = ink(0.2)
  g.beginPath()
  g.moveTo(0, floor)
  g.lineTo(width, floor)
  g.stroke()

  const wash = g.createLinearGradient(0, CLEAR + 0.5, 0, floor)
  wash.addColorStop(0, ink(held ? 0.035 : 0.07))
  wash.addColorStop(1, ink(0))
  g.fillStyle = wash
  g.beginPath()
  g.moveTo(0, floor)
  top.forEach((tall, x) => g.lineTo(x, floor - tall))
  g.lineTo(width, floor)
  g.fill()

  g.lineWidth = ratio > 1 ? 0.7 : 1
  lines.slice(0, -1).forEach((line, i) => stroke(line, x => lit((ratio > 1 ? 1 : 0.75) * (0.2 + 0.4 * facing(line, x)) * there[i][x], x)))
  g.lineWidth = 1
  stroke(top, x => lit((0.62 + 0.38 * facing(top, x)) * step(0.1, 1.2, top[x]), x))

  if (!read) return
  const x = markOf(top, daily, at)
  g.fillStyle = ink(1)
  g.fillRect(Math.max(0, Math.min(width - 6, x - 3)), Math.round((floor - top[x]) * ratio) / ratio - 3, 6, 6)
}

/**
 * One project's half year as hills on one ground line (ADR-0197): an update is a small hill,
 * updates close together pile up into a high one, and where there are none only the ground is
 * left. A line inside for every weekday, so a hill with many is work on many days. All rows
 * are on one scale, so a busy project's is the taller one; the number is in the words.
 */
export default function DayHills({ row, most, width, at }) {
  const canvas = useRef(null)
  // A row is made anew on every render, so what it holds is compared.
  const days = row.daily.join(), daily = useMemo(() => days.split(',').map(Number), [days])
  const { lines, height: tall } = useMemo(() => dayHills(daily, most, width), [daily, most, width])
  const there = useMemo(() => presence(lines), [lines])
  const height = tall + CLEAR + 1
  useEffect(() => {
    const el = canvas.current, g = width ? el.getContext('2d') : null
    if (!g) return undefined
    let screen = null
    const paint = () => {
      const ratio = window.devicePixelRatio || 1
      el.width = Math.round(width * ratio)
      el.height = Math.round(height * ratio)
      draw(g, { lines, there, width, height, daily, at, ratio, rgb: getComputedStyle(el).getPropertyValue('--kt-ink-rgb').trim() || '236, 238, 240' })
      // Moved to another screen, or zoomed: the same picture in other pixels.
      screen?.removeEventListener('change', paint)
      screen = window.matchMedia?.(`(resolution: ${ratio}dppx)`)
      screen?.addEventListener('change', paint)
    }
    paint()
    return () => screen?.removeEventListener('change', paint)
  }, [lines, there, daily, height, width, at])
  return <canvas ref={canvas} className={s.hills} style={{ height }} aria-hidden="true" />
}
