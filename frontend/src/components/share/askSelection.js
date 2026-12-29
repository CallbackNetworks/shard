// Asking about a part of the page (ADR-0168). An element that stands for something a
// visitor could ask about carries `data-ask="<kind>:<name>"` — a project, a task, a
// decision. Dragging a box over the page collects the ones it touches, and their names
// go to the assistant with the question.
//
// Names, not pixels: the assistant only ever knows what the page already shows
// (ADR-0098), and it reads text. A name it can find in the data it was given is a more
// exact pointer than a picture of it, and needs no model that can see.

export const MAX_ABOUT = 12

const touches = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

/** `candidates`: [{ ask, rect }] in page order. Returns [{ kind, name }], each once. */
export function selectionOf(box, candidates) {
  const seen = new Set()
  const out = []
  for (const c of candidates) {
    if (!c.ask || seen.has(c.ask) || !touches(box, c.rect)) continue
    seen.add(c.ask)
    const cut = c.ask.indexOf(':')
    out.push({ kind: c.ask.slice(0, cut), name: c.ask.slice(cut + 1) })
    if (out.length === MAX_ABOUT) break
  }
  return out
}

/** Everything on screen right now that can be asked about. */
export function askCandidates(root = document) {
  const sheet = root.querySelector('.kt-share-peek'), over = sheet?.getBoundingClientRect()
  const under = ({ el, rect }) => {
    const x = (rect.left + rect.right) / 2, y = (rect.top + rect.bottom) / 2
    return over && !sheet.contains(el) && x > over.left && x < over.right && y > over.top && y < over.bottom
  }
  return [...root.querySelectorAll('[data-ask]')]
    .map(el => ({ el, ask: el.getAttribute('data-ask'), rect: el.getBoundingClientRect() }))
    // A folded panel still has a box, and so has what an open one stands over; what cannot
    // be seen cannot be pointed at.
    .filter(c => !under(c) && c.rect.width > 0 && c.rect.height > 0 && getComputedStyle(c.el).visibility !== 'hidden')
}

/** What the question is sent with: one line naming the selection, then the question. */
export function withAbout(about, question) {
  if (!about.length) return question
  const named = about.map(a => `${a.kind} "${a.name}"`).join(', ')
  return `About ${named}:\n${question || 'What should I know about this?'}`
}
