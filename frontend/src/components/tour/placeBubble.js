// Where the tour bubble goes, as a pure function of what is on screen.
//
// The first version estimated the bubble at 160px tall and placed it against that
// guess, which failed two ways: a long step (or the zh-TW copy) is taller than the
// guess, and an anchor taller than the viewport (a whole panel) fits *neither* above
// nor below — the flip from bottom to top flipped straight back, and the bubble was
// positioned past the bottom edge with its Next button unreachable. A tour whose
// controls are off-screen is a tour you cannot leave except by Escape, which nobody
// is told about.
//
// So: measure the bubble, try the declared side, then the others, and when nothing
// fits, keep the bubble on screen anyway. Covering part of the highlighted element is
// a cost; a bubble you cannot click is a dead end.

export const MARGIN = 8

const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(v, hi))
}

function candidate(side, rect, w, h, gap) {
  if (side === 'bottom') return { top: rect.top + rect.height + gap, left: rect.left }
  if (side === 'top') return { top: rect.top - gap - h, left: rect.left }
  if (side === 'right') return { top: rect.top, left: rect.left + rect.width + gap }
  return { top: rect.top, left: rect.left - gap - w }
}

// Does this side have room for the bubble along the axis that side is about? The
// cross axis is always fixable by sliding, so it does not decide anything.
function fits(side, rect, w, h, vw, vh, gap) {
  if (side === 'bottom') return rect.top + rect.height + gap + h <= vh - MARGIN
  if (side === 'top') return rect.top - gap - h >= MARGIN
  if (side === 'right') return rect.left + rect.width + gap + w <= vw - MARGIN
  return rect.left - gap - w >= MARGIN
}

/**
 * @param rect      the highlighted area, viewport coordinates
 * @param size      the bubble's measured { width, height }
 * @param viewport  { width, height }
 * @param preferred the step's declared placement
 * @returns {{ top: number, left: number, placement: string }} always inside the viewport
 *          when the bubble is no larger than it
 */
export function placeBubble(rect, size, viewport, preferred = 'bottom', gap = 14) {
  const { width: w, height: h } = size
  const { width: vw, height: vh } = viewport
  const order = [preferred, OPPOSITE[preferred], 'bottom', 'top', 'right', 'left']
  const side = order.find(p => fits(p, rect, w, h, vw, vh, gap))

  const maxTop = Math.max(MARGIN, vh - h - MARGIN)
  const maxLeft = Math.max(MARGIN, vw - w - MARGIN)

  if (!side) {
    // Nothing fits: the anchor fills the screen. Pin to the bottom edge, where the
    // eye goes after reading the highlighted area, and stay on screen.
    return { top: maxTop, left: clamp(rect.left, MARGIN, maxLeft), placement: 'overlay' }
  }
  const pos = candidate(side, rect, w, h, gap)
  return { top: clamp(pos.top, MARGIN, maxTop), left: clamp(pos.left, MARGIN, maxLeft), placement: side }
}
