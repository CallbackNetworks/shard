// The share payload, projected into the slice the Hierarchy page's readers speak.
//
// The public page carries what holds what and what waits for what (a parent's `subtasks`,
// a task's `blocked_by`) and no graph. `readWork` and `readWaits` (ADR-0185) take the
// `{nodes, edges}` shape `GET /api/graph/map` returns, so the share page hands them that
// shape and reads the visitor's work exactly as the owner's is read (ADR-0195), with no
// public twin of either reader.
//
// Pure on purpose: this is the whole translation, so it is tested without a DOM.

// The types the readers ask about. A public visitor has no access to `/graph-types`, and
// the payload only ever holds these four kinds (the server flattens a shared subtree into
// `projects`), so they are stated rather than fetched.
export const SHARE_NODE_TYPES = [
  { key: 'identity', label: 'Identity', is_builtin: true, roles: ['container'] },
  { key: 'project', label: 'Project', is_builtin: true, roles: ['container'] },
  { key: 'task', label: 'Task', is_builtin: true, roles: ['task'] },
  // A decision carries no roles (ADR-0118), so it stays out of every count of work.
  { key: 'decision', label: 'Decision', is_builtin: true, roles: [] },
]

/**
 * @param payload the body of `GET /share/node/{token}`
 * @returns `{nodes, edges}` in the `/graph/map` shape, holding only what the payload
 *          already shows. An edge whose far end is not in the payload is dropped, because
 *          it would point at nothing; what waits across the edge of the link is counted in
 *          a task's `unshared` instead, which names nothing (ADR-0202).
 */
export function buildShareSlice(payload) {
  const nodes = []
  const edges = []
  const nodeIds = new Set()
  const edgeIds = new Set()

  const addNode = (node) => {
    if (nodeIds.has(node.id)) return
    nodeIds.add(node.id)
    nodes.push({ status: null, priority: null, due_date: null, data: {}, ...node })
  }
  const addEdge = (source_id, target_id, rel_type) => {
    const id = `${rel_type}:${source_id}:${target_id}`
    if (edgeIds.has(id) || source_id === target_id) return
    edgeIds.add(id)
    edges.push({ id, source_id, target_id, rel_type })
  }

  const projects = (payload?.projects || []).filter(p => p.status === 'active')
  // Only an identity share has an owner distinct from the work: for a project or a
  // generic container the payload's `identity` block *is* the shared node, restated
  // as a page header, and emitting it again would draw the project twice.
  const owner = payload?.meta?.scope === 'identity' ? payload?.identity : null

  if (owner?.id) {
    addNode({
      id: owner.id,
      type: 'identity',
      title: owner.name,
      status: 'active',
      data: { color: owner.color, avatar: owner.avatar },
    })
  }

  for (const project of projects) {
    addNode({ id: project.id, type: 'project', title: project.name, status: project.status || 'active' })
    // The payload lists what the person holds and not by which relation (`contains` or
    // `owns`, ADR-0095), and a visitor can file nothing: every project is simply theirs.
    if (owner?.id) addEdge(owner.id, project.id, 'contains')

    for (const task of project.tasks || []) {
      addNode({
        id: task.id,
        type: 'task',
        title: task.title,
        status: task.status,
        priority: task.priority,
        due_date: task.due_date,
        unshared: task.unshared,
      })
      addEdge(project.id, task.id, 'contains')
      // A subtask is work (ADR-0094) and a node here; the readers fold it into its
      // parent (ADR-0183), so a task and everything under it count once.
      for (const sub of task.subtasks || []) {
        addNode({ id: sub.id, type: 'task', title: sub.title, status: sub.status, priority: sub.priority, unshared: sub.unshared })
        addEdge(task.id, sub.id, 'contains')
      }
    }

    for (const decision of project.decisions || []) {
      addNode({
        id: decision.id,
        type: 'decision',
        title: decision.name,
        // The state lives on the column for every other type and now for this one too
        // (ADR-0130); the payload spells the field `decision_status`, the slice does not.
        status: decision.decision_status || 'proposed',
      })
      addEdge(project.id, decision.id, 'contains')
    }
  }

  // Once every node exists: a task may wait on one listed under a later project.
  for (const project of projects) {
    for (const task of (project.tasks || []).flatMap(row => [row, ...(row.subtasks || [])])) {
      // `blocked_by` and `blocking` are the same row read from two ends; taking one
      // direction keeps a dependency from being counted twice.
      for (const dep of task.blocked_by || []) addEdge(task.id, dep.id, 'depends_on')
    }
  }

  return {
    nodes,
    edges: edges.filter(e => nodeIds.has(e.source_id) && nodeIds.has(e.target_id)),
  }
}
