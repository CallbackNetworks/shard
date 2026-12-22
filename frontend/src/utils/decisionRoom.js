export function decisionStatus(decision) {
  return decision?.decision_status || 'proposed'
}

/**
 * Group decisions into supersession lineages — how the thinking got here (ADR-0118).
 *
 * A lineage is headed by a decision nothing (visible) supersedes and runs backwards
 * through `supersedes` to the oldest record it replaced. A decision with no relations is
 * a lineage of one, which is what almost all of them are today; the shape is the same
 * either way so the view never needs two renderings.
 *
 * Resolution happens within the *visible* set, the same rule the structure map and the
 * board follow (ADR-0069, ADR-0094): filtering a project out promotes its children to
 * heads instead of hiding them behind a parent that is not on screen.
 */
export function buildDecisionLineages(decisions = []) {
  const byId = new Map(decisions.map(d => [d.id, d]))
  const visible = (refs) => (refs || []).map(r => r.id).filter(id => byId.has(id))
  const seen = new Set()

  // `parentId` is the decision one step *newer* in the chain — the one whose
  // `supersedes` edge put this row here. The rail that draws the chain is that edge, so
  // the control that withdraws it belongs on the rail; without naming the parent the
  // connector would be a picture of a relation you could not act on.
  const walk = (decision, depth, parentId) => {
    if (!decision || seen.has(decision.id)) return []
    seen.add(decision.id)
    const rows = [{ decision, depth, parentId }]
    for (const id of visible(decision.supersedes)) rows.push(...walk(byId.get(id), depth + 1, decision.id))
    return rows
  }

  const lineage = (decision) => {
    const chain = walk(decision, 0, null)
    if (!chain.length) return null
    // The ids drawn in this chain. A card inside one suppresses the relation chips the
    // rail already states, and keeps the ones pointing outside it (ADR-0069's rule for
    // resolving within the visible set, applied to a card's own text).
    return { id: decision.id, head: decision, chain, chainIds: new Set(chain.map(r => r.decision.id)) }
  }

  const lineages = []
  for (const decision of decisions) {
    if (visible(decision.superseded_by).length) continue
    const built = lineage(decision)
    if (built) lineages.push(built)
  }
  // Anything left is in a supersession cycle — impossible through the API, possible in
  // data written by hand. Show it rather than silently dropping it.
  for (const decision of decisions) {
    if (seen.has(decision.id)) continue
    const built = lineage(decision)
    if (built) lineages.push(built)
  }

  // Longest first: a chain is the part of this page that carries history. Sort is stable,
  // so equal-length lineages keep the server's newest-first order.
  return lineages.sort((a, b) => b.chain.length - a.chain.length)
}

/** Does this decision match a free-text query? Name, then body, then the project it is
 *  filed under — a decision's title is an ADR line ("ADR-0118: …"), so typing a number
 *  has to reach it. */
export function decisionMatches(decision, query, projectName = '') {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [decision.name, decision.description, projectName]
    .some(field => (field || '').toLowerCase().includes(q))
}
