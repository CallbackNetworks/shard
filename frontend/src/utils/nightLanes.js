import { shorten } from './bulletin'

/**
 * The night as tracks: who had what open, and when (ADR-0179).
 *
 * Agents get bars, from their first word on a task to finishing it. CI and automation
 * get marks, because what they do has no length. A name stands inside its bar when it
 * fits and beside it when it does not, and the packing reserves that room, so a name is
 * never cut and never lies over somebody else's work.
 *
 * On a crowded night only what the running order also shows is named; the rest is there
 * as shape, and says its name when it is pointed at.
 */

const ms = v => (typeof v === 'number' ? v : Date.parse(v))

/** First track with room, else a new one. `x`/`y` are the ends including the name. */
export function pack(items) {
  const tracks = []
  for (const item of [...items].sort((p, q) => p.x - q.x)) {
    const track = tracks.find(t => t.end <= item.x)
    if (track) { track.items.push(item); track.end = item.y } else tracks.push({ items: [item], end: item.y })
  }
  return tracks.map(t => t.items)
}

export function nightLanes({ work = [], events = [], stories = [], start, end, width, named, narrow = false }) {
  const from = ms(start), to = ms(end), px = Math.max(1, width) / Math.max(1, to - from)
  const at = v => (ms(v) - from) * px
  const glyph = narrow ? 7.3 : 8.3, gap = 12
  const titles = new Map(stories.map(s => [s.id, s.title]))
  for (const e of events) if (e.title && !titles.has(e.subject_id)) titles.set(e.subject_id, e.title)
  const nameOf = (id, length = 0) => {
    const full = shorten(titles.get(id) || '', 200)
    return room(full) <= length ? full : shorten(full, narrow ? 20 : 30)
  }
  const room = text => text.length * glyph + 24
  const crowded = work.length + events.filter(e => e.hand !== 'agent').length > 18
  const long = (to - from) / 3
  const isNamed = (id, span = 0) => !crowded || span > long || named.has(id)

  const place = ({ x0, x1, name, inside }) => {
    if (!name || inside) return { side: name ? 'in' : null, x: x0, y: x1 + gap / 2 }
    const w = room(name)
    // Past the middle the name goes before the thing, or it would run off the end.
    return x1 + w > width ? { side: 'before', x: x0 - w, y: x1 + gap / 2 } : { side: 'after', x: x0, y: x1 + w }
  }

  const agents = new Map()
  for (const w of work) {
    const x0 = at(w.start), x1 = Math.max(at(w.end), x0)
    const point = x1 - x0 < 10 && !w.open
    const front = isNamed(w.subject_id, ms(w.end) - ms(w.start))
    const right = point ? x0 + 12 : x1
    const name = front ? nameOf(w.subject_id, point ? 0 : right - x0) : ''
    const item = {
      id: w.subject_id, kind: point ? 'mark' : 'bar', front, name, from: ms(w.start), to: ms(w.end),
      x0, x1: right, ...place({ x0, x1: right, name, inside: !point && room(name) <= right - x0 }),
    }
    if (!agents.has(w.name)) agents.set(w.name, [])
    agents.get(w.name).push(item)
  }

  const marks = hand => {
    const bySubject = new Map()
    for (const e of events) {
      if (e.hand !== hand) continue
      const id = e.subject_id || e.id
      if (!bySubject.has(id)) bySubject.set(id, [])
      bySubject.get(id).push({ at: ms(e.at), tone: e.status === 'failed' ? 'failed' : null })
    }
    // Going late writes nothing; it is the clock's doing, so it stands with automation.
    if (hand === 'automation') {
      for (const s of stories) if (s.kind === 'late') (bySubject.get(s.id) || bySubject.set(s.id, []).get(s.id)).push({ at: ms(s.at), tone: 'late' })
    }
    return [...bySubject].map(([id, list]) => {
      list.sort((p, q) => p.at - q.at)
      const x0 = at(list[0].at), x1 = at(list.at(-1).at) + 12
      const tone = list.some(m => m.tone === 'late') ? 'late' : list.some(m => m.tone === 'failed') ? 'failed' : null
      const front = tone ? true : isNamed(id)
      const name = front ? nameOf(id) : ''
      return { id, kind: 'mark', front, name, tone, list: list.map(m => ({ ...m, x: at(m.at) })), from: list[0].at, to: list.at(-1).at, x0, x1, ...place({ x0, x1, name, inside: false }) }
    })
  }

  return [
    // Whoever had the most open stands first.
    ...[...agents].sort((p, q) => hoursOpen(work, q[0]) - hoursOpen(work, p[0])).map(([name, items]) => ({ hand: 'agent', name, tracks: pack(items) })),
    ...['ci', 'automation'].map(hand => ({ hand, name: '', tracks: pack(marks(hand)) })),
  ].filter(lane => lane.tracks.length)
}

/** Which tasks each agent had open at a moment, for saying it in words. */
export function openAt(work, time) {
  const t = ms(time), by = new Map()
  for (const w of work) if (ms(w.start) <= t && (ms(w.end) > t || w.open)) by.set(w.name, [...(by.get(w.name) || []), w.subject_id])
  return [...by].map(([name, ids]) => ({ name, ids }))
}

/** Hours an agent had anything open, overlaps counted once. */
export function hoursOpen(work, name) {
  let total = 0, reach = 0
  for (const w of work.filter(x => x.name === name).sort((p, q) => ms(p.start) - ms(q.start))) {
    const a = Math.max(ms(w.start), reach), b = ms(w.end)
    if (b > a) total += b - a
    reach = Math.max(reach, b)
  }
  return total / 3600e3
}
