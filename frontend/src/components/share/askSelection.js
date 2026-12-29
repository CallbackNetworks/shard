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

/** `candidates`: [{ ask, rects }] in page order. Returns [{ kind, name }], each once. */
export function selectionOf(box, candidates) {
  const seen = new Set()
  const out = []
  for (const c of candidates) {
    if (!c.ask || seen.has(c.ask) || !c.rects.some(r => touches(box, r))) continue
    seen.add(c.ask)
    const cut = c.ask.indexOf(':')
    out.push({ kind: c.ask.slice(0, cut), name: c.ask.slice(cut + 1) })
    if (out.length === MAX_ABOUT) break
  }
  return out
}

/**
 * Everything on screen right now that can be asked about, and where it is. An element that
 * names something drawn elsewhere, as a mountain is, says where with `askArea()`.
 */
export function askCandidates(root = document) {
  const sheet = root.querySelector('.kt-share-peek'), over = sheet?.getBoundingClientRect()
  // A folded panel still has a box, and so has what an open one stands over; what cannot
  // be seen cannot be pointed at.
  const seen = el => r => {
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2
    const under = over && !sheet.contains(el) && x > over.left && x < over.right && y > over.top && y < over.bottom
    return !under && r.right > r.left && r.bottom > r.top
  }
  return [...root.querySelectorAll('[data-ask]')]
    .map(el => {
      // A mountain whose name is not shown is still there to be pointed at.
      const own = getComputedStyle(el).visibility === 'hidden' ? [] : [el.getBoundingClientRect()]
      return { ask: el.getAttribute('data-ask'), rects: [...own, ...(el.askArea?.() || [])].filter(seen(el)) }
    })
    .filter(c => c.rects.length)
}

/** What the question is sent with: one line naming the selection, then the question. */
export function withAbout(about, question) {
  if (!about.length) return question
  const named = about.map(a => `${a.kind} "${a.name}"`).join(', ')
  return `About ${named}:\n${question || 'What should I know about this?'}`
}
