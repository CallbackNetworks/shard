/**
 * The decision history as a commit graph (ADR-0176).
 *
 * The trunk is what holds today. When one decision replaces another, a side lane
 * leaves the newer one and runs down to the one it replaced, so "what did we think
 * before this" is a line to follow rather than a name to search for.
 */

export const isSettled = d => (d.decision_status || 'proposed') !== 'proposed'

/** Markdown sections by position: the first is why, the second is what. */
export function decisionGist(description = '') {
  const parts = String(description || '').split(/^##+\s+.*$/m)
  const clean = s => (s || '').replace(/^\s*[-*]\s+/gm, '').replace(/\s*\n\s*/g, ' ').trim()
  if (parts.length === 1) return { why: clean(parts[0]), what: '' }
  const [why = '', what = ''] = parts.slice(1).map(clean)
  return { why: why || clean(parts[0]), what }
}

/**
 * Newest first, except that a decision always stands above whatever it replaced:
 * a replacement written down later than its successor would otherwise need a line
 * running up the page.
 */
export function orderDecisions(decisions) {
  const byId = new Map(decisions.map(d => [d.id, d]))
  const keys = new Map()
  const key = (d, seen) => {
    if (keys.has(d.id)) return keys.get(d.id)
    if (seen.has(d.id)) return Date.parse(d.created_at) || 0
    seen.add(d.id)
    const older = (d.supersedes || []).map(r => byId.get(r.id)).filter(Boolean).map(o => key(o, seen) + 1)
    const k = Math.max(Date.parse(d.created_at) || 0, ...older)
    keys.set(d.id, k)
    return k
  }
  return [...decisions].sort((a, b) => key(b, new Set()) - key(a, new Set()))
}

/** Everything joined to a decision by replacement, in either direction. */
export function chainOf(decisions) {
  const byId = new Map(decisions.map(d => [d.id, d]))
  const chain = new Map()
  for (const d of decisions) {
    if (chain.has(d.id)) continue
    const stack = [d], members = []
    chain.set(d.id, d.id)
    while (stack.length) {
      const x = stack.pop()
      members.push(x.id)
      for (const r of [...(x.supersedes || []), ...(x.superseded_by || [])]) {
        const other = byId.get(r.id)
        if (other && !chain.has(other.id)) { chain.set(other.id, d.id); stack.push(other) }
      }
    }
  }
  return chain
}

/**
 * Where each row's dot stands and which lines join them.
 *
 * `flat` puts every row on one line, for a list that already sets each chain apart.
 * @returns {{lane:number[], hue:(number|null)[], edges:{from:number,to:number,lane:number,hue:number}[], width:number}}
 */
export function decisionLanes(rows, { flat = false } = {}) {
  const at = new Map(rows.map((d, i) => [d.id, i]))
  const lane = rows.map(() => 0)
  const hue = rows.map(() => null)
  const placed = rows.map(() => false)
  const busyUntil = [] // side lane -> last row it is occupied through
  const edges = []
  let hues = 0

  rows.forEach((d, i) => {
    const older = (d.supersedes || []).map(r => at.get(r.id)).filter(j => j > i).sort((a, b) => a - b)
    if (!older.length) return
    hue[i] ??= hues++
    older.forEach((j, n) => {
      if (!placed[j]) {
        placed[j] = true
        hue[j] = hue[i]
        if (!flat) {
          // The first keeps going down the lane its successor is already on.
          let l = n === 0 && lane[i] > 0 ? lane[i] : 1
          if (!(n === 0 && lane[i] > 0)) while (busyUntil[l] > i) l++
          lane[j] = l
          busyUntil[l] = j
        }
      }
      edges.push({ from: i, to: j, lane: lane[j], hue: hue[i] })
    })
  })
  return { lane, hue, edges, width: Math.max(0, ...lane) }
}
