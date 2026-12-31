import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { projectWeeks } from '../../../utils/projectWeeks'
import WeekLayers from '../WeekLayers'
import s from '../ProjectWeeks.module.css'

const NOW = new Date(2026, 5, 30, 12).getTime()
const day = (ago, count) => ({ date: `2026-06-${30 - ago}`, count })

/** The rows of `projects`, each a list of days, over three weeks: how tall they are and what they draw. */
function drawn(projects) {
  const { rows, most } = projectWeeks(projects.map((days, i) => ({ id: i, name: `p${i}`, days })), NOW, 3)
  return [0, 1].map(id => {
    const { container } = render(<WeekLayers row={rows.find(r => r.id === id)} most={most} width={300} at={null} />)
    return {
      height: Number(container.querySelector('svg').getAttribute('height')),
      days: container.querySelector(`.${s.day}`).getAttribute('d'),
    }
  })
}
const slow = [day(8, 2), day(9, 2), day(10, 1)]

describe('WeekLayers', () => {
  it('gives every row the same room while no project is busy', () => {
    const [a, b] = drawn([[day(8, 6), day(9, 4)], slow])
    expect([a.height, b.height]).toEqual([24, 24])
    expect(b.days).not.toBe('')
  })

  it('makes a busy row taller, and not the others lower', () => {
    const calm = drawn([[day(8, 6), day(9, 4)], slow])[1], [busy, other] = drawn([[day(8, 14), day(9, 14)], slow])
    expect(busy.height).toBe(60)
    expect(other).toEqual(calm)
  })

  it('stops there, and draws no line where the days would run together', () => {
    const [busy, other] = drawn([[day(8, 200), day(9, 100)], slow])
    expect(busy.height).toBe(60)
    expect(busy.days).not.toBe('')
    expect(other.days).toBe('')
  })
})
