// How wide a word will be, asked of the browser's own type before anything is drawn.
let pen
function context() {
  if (pen === undefined) {
    try { pen = document.createElement('canvas').getContext('2d') || null } catch { pen = null }
  }
  return pen
}

/** Where there is no canvas (a test), a guess: a full-width letter is as wide as it is tall. */
const guess = (text, size) => [...text].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? size : size * 0.52), 0)

export function widthOf(text, { weight = 400, size = 15 } = {}) {
  const g = context()
  if (!g?.measureText) return Math.ceil(guess(text, size))
  g.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`
  return Math.ceil(g.measureText(text).width)
}
