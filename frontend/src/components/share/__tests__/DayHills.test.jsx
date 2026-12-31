import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { projectWeeks } from '../../../utils/projectWeeks'
import DayHills from '../DayHills'

const NOW = new Date(2026, 5, 30, 12).getTime()
const day = (ago, count) => ({ date: `2026-06-${30 - ago}`, count })
const { rows: [row], most } = projectWeeks([{ id: 1, name: 'p', days: [day(8, 1), day(12, 3)] }], NOW, 6)

/** Everything a canvas was told, in order: the strokes with their colour and the squares. */
let strokes, squares
beforeEach(() => {
  strokes = []
  squares = []
  let path = []
  const g = {
    beginPath: () => { path = [] },
    moveTo: (x, y) => path.push([x, y]),
    lineTo: (x, y) => path.push([x, y]),
    stroke: () => strokes.push({ path, colour: g.strokeStyle }),
    fillRect: (...box) => squares.push(box),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    setTransform: () => {},
    fill: () => {},
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g)
})
afterEach(() => vi.restoreAllMocks())

const show = props => render(<DayHills row={row} most={most} width={420} at={null} {...props} />)
const brightest = (from, to) => Math.max(...strokes.slice(1).filter(s => s.path.some(([x]) => x >= from && x <= to)).map(s => Number(s.colour.match(/[\d.]+(?=\)$)/)[0])))

describe('DayHills', () => {
  it('draws the ground all the way, and hills only where there were updates', () => {
    show()
    expect(strokes[0].path.map(p => p[0])).toEqual([0, 420])
    const xs = strokes.slice(1).flatMap(s => s.path.map(p => p[0]))
    expect(Math.min(...xs)).toBeGreaterThan(150)
    expect(Math.max(...xs)).toBeLessThan(420)
    expect(squares).toEqual([])
  })

  it('lights the week being read, with a square on the day that brought the most', () => {
    show({ at: 4 })
    expect(brightest(285, 305)).toBeGreaterThan(brightest(220, 260))
    // Twelve days ago, the thirtieth of forty-two.
    expect(squares.map(([x]) => x + 3)).toEqual([295])
  })

  it('has no square in a week without an update', () => {
    show({ at: 5 })
    expect(squares).toEqual([])
  })

  it('keeps the square on the picture when it is today being read', () => {
    const { rows: [now] } = projectWeeks([{ id: 1, name: 'p', days: [day(0, 1)] }], NOW, 6)
    show({ row: now, at: 5, width: 100 })
    expect(squares[0][0]).toBe(94)
  })

  it('waits for its width', () => {
    show({ width: 0 })
    expect(strokes).toEqual([])
  })
})
