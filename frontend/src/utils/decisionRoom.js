export function decisionStatus(decision) {
  return decision?.decision_status || 'proposed'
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
