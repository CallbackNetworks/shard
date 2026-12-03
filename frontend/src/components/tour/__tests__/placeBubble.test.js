import { describe, it, expect } from 'vitest'
import { placeBubble, MARGIN } from '../placeBubble'

const VIEW = { width: 1280, height: 800 }
const SIZE = { width: 320, height: 220 }

function onScreen({ top, left }, size = SIZE, view = VIEW) {
  return top >= MARGIN && left >= MARGIN
    && top + size.height <= view.height - MARGIN
    && left + size.width <= view.width - MARGIN
}

describe('placeBubble', () => {
  it('honours the declared side when it has room', () => {
    const pos = placeBubble({ top: 100, left: 200, width: 300, height: 40 }, SIZE, VIEW, 'bottom')
    expect(pos.placement).toBe('bottom')
    expect(pos.top).toBe(100 + 40 + 14)
  })

  it('flips to the other side when the declared one has no room', () => {
    const pos = placeBubble({ top: 700, left: 200, width: 300, height: 40 }, SIZE, VIEW, 'bottom')
    expect(pos.placement).toBe('top')
    expect(onScreen(pos)).toBe(true)
  })

  // The reported defect: an anchor taller than the viewport fits neither above nor
  // below, and the old flip sent the bubble past the bottom edge.
  it('keeps the bubble on screen when the anchor fills the viewport', () => {
    const pos = placeBubble({ top: -50, left: 72, width: 1200, height: 1400 }, SIZE, VIEW, 'bottom')
    expect(onScreen(pos)).toBe(true)
  })

  it('uses the real height, not a guess', () => {
    // 160px would fit below this anchor; the measured 220px does not.
    const pos = placeBubble({ top: 560, left: 200, width: 300, height: 40 }, SIZE, VIEW, 'bottom')
    expect(pos.placement).toBe('top')
    expect(onScreen(pos)).toBe(true)
  })

  it('stays on a phone-width screen', () => {
    const view = { width: 360, height: 640 }
    const size = { width: 344, height: 260 }
    for (const preferred of ['top', 'bottom', 'left', 'right']) {
      const pos = placeBubble({ top: 200, left: 20, width: 320, height: 300 }, size, view, preferred)
      expect(onScreen(pos, size, view)).toBe(true)
    }
  })
})
