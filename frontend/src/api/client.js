import axios from 'axios'
import { globalAddToast } from '../context/ToastContext'
import { enqueue } from './offlineQueue'

// Internal API is namespaced under /api (ADR-0036) so backend paths never collide
// with SPA page routes. Public share calls below use plain axios and stay at root.
const api = axios.create({ baseURL: '/api' })

// Exported for the offline replay, which has to reuse this instance's auth header rather
// than assemble a second, drifting copy of it.
export default api

api.interceptors.request.use(config => {
  const token = localStorage.getItem('auth_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

/**
 * Parse Pydantic 422 validation errors into a readable message.
 */
export function parse422(err) {
  const detail = err.response?.data?.detail
  if (!Array.isArray(detail)) {
    if (typeof detail === 'string') return detail
    return err.response?.data?.message || err.message || 'Validation error'
  }
  return detail
    .map(d => {
      const field = (d.loc || []).filter(l => l !== 'body').join('.')
      return field ? `${field}: ${d.msg}` : d.msg
    })
    .join('; ')
}

const WRITE_METHODS = ['post', 'put', 'patch', 'delete']

/**
 * A write that failed because there was no network, rather than because the server said no.
 *
 * Queued here — at the one point every write already passes through — so no list of
 * "mutations that support offline" has to be kept in step with the features. A `FormData`
 * body is the exception: replaying a file picked in a previous session is not something
 * this can honestly promise, so those are left to fail and say so.
 */
async function queueIfOffline(err) {
  const cfg = err.config
  if (err.response || !cfg || cfg._replay) return false
  if (!WRITE_METHODS.includes((cfg.method || '').toLowerCase())) return false
  if (typeof FormData !== 'undefined' && cfg.data instanceof FormData) return false
  if (navigator.onLine) return false

  try {
    await enqueue({
      method: cfg.method.toUpperCase(),
      url: `${cfg.baseURL || ''}${cfg.url}`,
      data: typeof cfg.data === 'string' ? JSON.parse(cfg.data) : cfg.data,
    })
    return true
  } catch {
    // IndexedDB unavailable (private window, quota). Better to report the failure than to
    // claim the change was kept.
    return false
  }
}

api.interceptors.response.use(null, async err => {
  if (await queueIfOffline(err)) {
    globalAddToast(
      'Offline — this change is queued and will be sent when the connection is back',
      'info',
    )
    err.queuedOffline = true
    return Promise.reject(err)
  }
  if (!err.response && !err.config?._replay && !err.config?._silent) {
    // A network failure has no `err.response`, so the branch below never fired and these
    // simply disappeared.
    globalAddToast(err.message || 'Network error', 'error')
  }
  if (err.response?.status === 401 && window.location.pathname !== '/' && window.location.pathname !== '/login') {
    const isBackgroundRefetch = err.config?._isBackgroundRefetch
    if (!isBackgroundRefetch) {
      localStorage.removeItem('auth_token')
      window.location.href = '/login'
    }
  }
  // Show toast for 422 validation errors and 4xx/5xx server errors
  if (err.response && !err.config?._isBackgroundRefetch && !err.config?._silent) {
    const status = err.response.status
    if (status === 422) {
      globalAddToast(parse422(err), 'error')
    } else if (status >= 400 && status !== 401) {
      const msg = err.response.data?.detail || err.response.data?.message || `Error ${status}`
      globalAddToast(typeof msg === 'string' ? msg : JSON.stringify(msg), 'error')
    }
  }
  return Promise.reject(err)
})

// Projects — reads stay on /projects (enriched); writes go through the node surface
// (ADR-0043): a project is a container node. name -> title; the rest folds into data.
export const getProjects = () => api.get('/projects').then(r => r.data)
export const createProject = ({ name, status = 'active', ...rest }) =>
  createNode({ type: 'project', title: name, status, data: rest })
export const updateProject = (id, { name, status, ...rest }) =>
  updateNode(id, {
    ...(name !== undefined ? { title: name } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(Object.keys(rest).length ? { data: rest } : {}),
  })
export const deleteProject = (id) => deleteNode(id)
export const getProject = (id) => api.get(`/projects/${id}`).then(r => r.data)
export const getIcalToken = () => api.get('/settings/ical-token').then(r => r.data)
export const rotateGlobalIcalToken = () => api.post('/settings/ical-token/rotate').then(r => r.data)

// Tasks. Writes go through the single graph write surface /nodes (ADR-0040):
// container_id files the task under its project; parent_id (in data) nests a
// subtask; the response is the enriched TaskOut shape. Reads and sub-resources
// (reorder, memberships, external issue, ...) keep their dedicated routes.
export const createTask = (projectId, data) => api.post('/nodes', { type: 'task', container_id: projectId, ...data }).then(r => r.data)
export const updateTask = (projectId, taskId, data) => api.patch(`/nodes/${taskId}`, data).then(r => r.data)
export const deleteTask = (projectId, taskId) => api.delete(`/nodes/${taskId}`)
export const createExternalIssue = (projectId, taskId, provider) => api.post(`/projects/${projectId}/tasks/${taskId}/create-external-issue`, provider ? { provider } : {}).then(r => r.data)
export const regenerateToken = (projectId, taskId) => api.post(`/projects/${projectId}/tasks/${taskId}/regenerate-token`).then(r => r.data)
// The signing secret is never carried in a task payload (ADR-0059) and the callback
// refuses unsigned requests (ADR-0060), so reading it is its own deliberate request —
// logged as an activity — rather than a field somebody happens to already be holding.
export const getWebhookConfig = (taskId) => api.get(`/nodes/${taskId}/webhook`).then(r => r.data)
export const rotateWebhookSecret = (taskId) => api.post(`/nodes/${taskId}/webhook/rotate-secret`).then(r => r.data)
export const reorderTasks = (projectId, taskIds) => api.post(`/projects/${projectId}/tasks/reorder`, { task_ids: taskIds })
// Cross-project membership (ADR-0032): a task can belong to multiple projects via contains edges.
export const addTaskMembership = (projectId, taskId, targetProjectId) =>
  api.post(`/projects/${projectId}/tasks/${taskId}/memberships/${targetProjectId}`).then(r => r.data)
export const removeTaskMembership = (projectId, taskId, targetProjectId) =>
  api.delete(`/projects/${projectId}/tasks/${taskId}/memberships/${targetProjectId}`)

// Labels — reads/assignment stay on /projects; label entity writes go through the
// node surface (ADR-0043): a label is a container-scoped node (project contains label).
export const createLabel = (projectId, { name, ...rest }) =>
  createNode({ type: 'label', container_id: projectId, title: name, data: rest })
export const updateLabel = (projectId, labelId, { name, ...rest }) =>
  updateNode(labelId, {
    ...(name !== undefined ? { title: name } : {}),
    ...(Object.keys(rest).length ? { data: rest } : {}),
  })
export const deleteLabel = (projectId, labelId) => deleteNode(labelId)
export const addLabelToTask = (projectId, taskId, labelId) =>
  api.post(`/projects/${projectId}/tasks/${taskId}/labels/${labelId}`).then(r => r.data)
// The DELETE half has always existed on the backend (routers/labels.py) and is
// reachable through MCP; the UI simply never called it, so a label applied at
// creation time could never be taken off again.
export const removeLabelFromTask = (projectId, taskId, labelId) =>
  api.delete(`/projects/${projectId}/tasks/${taskId}/labels/${labelId}`).then(r => r.data)

// Cycles — reads/linking/duplicate stay on /projects; cycle entity writes go through
// the node surface (ADR-0043): a cycle is a container-scoped node; end_date -> due_date.
export const getCycles = (projectId) => api.get(`/projects/${projectId}/cycles`).then(r => r.data)
export const createCycle = (projectId, { name, status = 'draft', start_date, end_date, ...rest }) =>
  createNode({
    type: 'cycle', container_id: projectId, title: name, status,
    ...(start_date !== undefined ? { start_date } : {}),
    ...(end_date !== undefined ? { due_date: end_date } : {}),
    data: rest,
  })
export const updateCycle = (projectId, cycleId, { name, status, start_date, end_date, ...rest }) =>
  updateNode(cycleId, {
    ...(name !== undefined ? { title: name } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(start_date !== undefined ? { start_date } : {}),
    ...(end_date !== undefined ? { due_date: end_date } : {}),
    ...(Object.keys(rest).length ? { data: rest } : {}),
  })
export const deleteCycle = (projectId, cycleId) => deleteNode(cycleId)
export const addTaskToCycle = (projectId, cycleId, taskId) =>
  api.post(`/projects/${projectId}/cycles/${cycleId}/tasks/${taskId}`).then(r => r.data)
export const removeTaskFromCycle = (projectId, cycleId, taskId) =>
  api.delete(`/projects/${projectId}/cycles/${cycleId}/tasks/${taskId}`)
export const duplicateCycle = (projectId, cycleId) =>
  api.post(`/projects/${projectId}/cycles/${cycleId}/duplicate`).then(r => r.data)
export const compareCycles = (projectId, cycleId, compareWithId) =>
  api.get(`/projects/${projectId}/cycles/${cycleId}/compare`, { params: { compare_with: compareWithId } }).then(r => r.data)

// Integrations
export const getIntegrations = () => api.get('/integrations').then(r => r.data)
export const createIntegration = (data) => api.post('/integrations', data).then(r => r.data)
export const updateIntegration = (id, data) => api.patch(`/integrations/${id}`, data).then(r => r.data)
export const deleteIntegration = (id) => api.delete(`/integrations/${id}`)
export const testIntegration = (id) => api.post(`/integrations/${id}/test`).then(r => r.data)

// API Keys
export const getApiKeys = () => api.get('/api-keys').then(r => r.data)
export const createApiKey = (data) => api.post('/api-keys', data).then(r => r.data)
export const updateApiKey = (id, data) => api.patch(`/api-keys/${id}`, data).then(r => r.data)
export const rotateApiKey = (id) => api.post(`/api-keys/${id}/rotate`).then(r => r.data)
export const deleteApiKey = (id) => api.delete(`/api-keys/${id}`)
export const getAgentSummary = () => api.get('/api-keys/agents/summary').then(r => r.data)

// Identities — reads stay on /identities (enriched: project_count, share state,
// hub stats); writes go through the generic node/edge surface (ADR-0041 B). An
// identity is a shareable node; the write core seeds its share_token on create,
// and project links are `identity -> project` `owns` edges.
export const getIdentities = () => api.get('/identities').then(r => r.data)
export const createIdentity = ({ name, ...rest }) => createNode({ type: 'identity', title: name, data: rest })
export const updateIdentity = (id, { name, ...rest }) => {
  const patch = {}
  if (name !== undefined) patch.title = name
  if (Object.keys(rest).length) patch.data = rest
  return updateNode(id, patch)
}
export const deleteIdentity = (id) => deleteNode(id)
export const linkProjectIdentity = (identityId, projectId) => attachNodeEdge(identityId, { target_id: projectId, rel_type: 'owns' })
export const unlinkProjectIdentity = (identityId, projectId) => detachNodeEdge(identityId, projectId, 'owns')
export const getIdentityHubStats = () => api.get('/identities/hub-stats').then(r => r.data)

// Focus (ADR-0081): every identity plus every non-project container-role node
// (e.g. a custom "organization" type), each with the project ids it reaches via
// contains/owns. Backs the sidebar Focus control.
export const getFocusTargets = () => api.get('/focus-targets').then(r => r.data)

// Activity
export const getActivity = (params = {}) => api.get('/activity', { params }).then(r => r.data)
// Minutes east of UTC: what counts as a day is the reader's (ADR-0179).
export const getBulletin = () => api.get('/activity/bulletin', { params: { tz_offset: -new Date().getTimezoneOffset() } }).then(r => r.data)
export const getActivityWatches = () => api.get('/activity-watches').then(r => r.data)
export const createActivityWatch = (data) => api.post('/activity-watches', data).then(r => r.data)
export const deleteActivityWatch = (id) => api.delete(`/activity-watches/${id}`)

// Comments
export const getComments = (projectId, taskId) =>
  api.get(`/projects/${projectId}/tasks/${taskId}/comments`).then(r => r.data)
export const createComment = (projectId, taskId, data) =>
  api.post(`/projects/${projectId}/tasks/${taskId}/comments`, data).then(r => r.data)
export const deleteComment = (projectId, taskId, commentId) =>
  api.delete(`/projects/${projectId}/tasks/${taskId}/comments/${commentId}`)

// Task dependencies
export const addDependency = (projectId, taskId, dependsOnId) =>
  api.post(`/projects/${projectId}/tasks/${taskId}/dependencies/${dependsOnId}`).then(r => r.data)
export const removeDependency = (projectId, taskId, dependsOnId) =>
  api.delete(`/projects/${projectId}/tasks/${taskId}/dependencies/${dependsOnId}`)

// Search
export const search = (q, projectId) =>
  api.get('/search', { params: { q, ...(projectId ? { project_id: projectId } : {}) } }).then(r => r.data)

// Workflow Rules
export const getWorkflowRules = (projectId) =>
  api.get('/workflow-rules', { params: projectId ? { project_id: projectId } : {} }).then(r => r.data)
export const createWorkflowRule = (data) => api.post('/workflow-rules', data).then(r => r.data)
export const updateWorkflowRule = (id, data) => api.patch(`/workflow-rules/${id}`, data).then(r => r.data)
export const deleteWorkflowRule = (id) => api.delete(`/workflow-rules/${id}`)
// Dry-run against any node, not only a task (ADR-0049/0054): the answer for a non-task
// subject — every task-only action skipped — is exactly what the user needs to see.
export const testWorkflowRule = (ruleId, nodeId) =>
  api.post(`/workflow-rules/${ruleId}/test`, null, { params: { node_id: nodeId } }).then(r => r.data)
// Triggers, condition fields/ops and action types, served by the engine so the UI keeps
// no copy of any of them (ADR-0048, ADR-0049)
export const getWorkflowRuleVocabulary = (projectId) =>
  api.get('/workflow-rules/vocabulary', { params: projectId ? { project_id: projectId } : {} }).then(r => r.data)

// Notifications
export const getNotifications = (params = {}) => api.get('/notifications', { params }).then(r => r.data)
export const getUnreadCount = () => api.get('/notifications/unread-count').then(r => r.data)
export const markNotificationRead = (id) => api.patch(`/notifications/${id}/read`).then(r => r.data)
export const markAllNotificationsRead = () => api.post('/notifications/mark-all-read')
export const dismissNotification = (id) => api.delete(`/notifications/${id}`)

// Webhook delivery logs
export const getAllDeliveries = (params = {}) =>
  api.get('/deliveries', { params }).then(r => r.data)
export const getDeliveries = (integrationId, params = {}) =>
  api.get(`/integrations/${integrationId}/deliveries`, { params }).then(r => r.data)
export const retryDelivery = (deliveryId) =>
  api.post(`/deliveries/${deliveryId}/retry`).then(r => r.data)
export const purgeDeliveries = (olderThanDays = 30) =>
  api.delete('/deliveries', { params: { older_than_days: olderThanDays } })
export const bulkRetryDeliveries = (integrationId) =>
  api.post(`/integrations/${integrationId}/retry-all`).then(r => r.data)
export const getIntegrationHealth = (integrationId) =>
  api.get(`/integrations/${integrationId}/health`).then(r => r.data)

// Subscribable event types, served by the notifier so the UI keeps no copy (ADR-0047)
export const getIntegrationEvents = () =>
  api.get('/integrations/events').then(r => r.data)

// Which causes an integration can narrow to (ADR-0048); empty selection means all.
export const getIntegrationSources = () =>
  api.get('/integrations/sources').then(r => r.data)

// Integration templates
export const getIntegrationTemplates = () =>
  api.get('/integrations/templates').then(r => r.data)
export const getIntegrationTemplate = (templateId) =>
  api.get(`/integrations/templates/${templateId}`).then(r => r.data)

// Webhook events (build history). Under `/api/nodes`, not `/webhook` (ADR-0085): the old
// path sat on the auth-bypassed prefix a CI runner posts to, and this client's baseURL is
// `/api`, so the call it produced (`/api/webhook/events/...`) had never matched any route.
export const getWebhookEvents = (nodeId, params = {}) =>
  api.get(`/nodes/${nodeId}/webhook-events`, { params }).then(r => r.data)

// CI/CD pipeline triggers

// Recurrence
export const setRecurrence = (projectId, taskId, data) =>
  api.post(`/projects/${projectId}/tasks/${taskId}/recurrence`, data).then(r => r.data)
export const updateRecurrence = (projectId, taskId, data) =>
  api.patch(`/projects/${projectId}/tasks/${taskId}/recurrence`, data).then(r => r.data)
export const removeRecurrence = (projectId, taskId) =>
  api.delete(`/projects/${projectId}/tasks/${taskId}/recurrence`)

// Attachments
export const getAttachments = (projectId, taskId) =>
  api.get(`/projects/${projectId}/tasks/${taskId}/attachments`).then(r => r.data)
export const uploadAttachment = (projectId, taskId, file) => {
  const form = new FormData()
  form.append('file', file)
  return api.post(`/projects/${projectId}/tasks/${taskId}/attachments`, form).then(r => r.data)
}
export const deleteAttachment = (projectId, taskId, attachmentId) =>
  api.delete(`/projects/${projectId}/tasks/${taskId}/attachments/${attachmentId}`)
export const getAttachmentUrl = (projectId, taskId, attachmentId) =>
  `/projects/${projectId}/tasks/${taskId}/attachments/${attachmentId}/download`

// Templates
export const getTemplates = (projectId) =>
  api.get('/templates', { params: projectId ? { project_id: projectId } : {} }).then(r => r.data)
export const createTemplate = (data) => api.post('/templates', data).then(r => r.data)
export const updateTemplate = (id, data) => api.patch(`/templates/${id}`, data).then(r => r.data)
export const deleteTemplate = (id) => api.delete(`/templates/${id}`)

// Decisions
// Decisions — reads on /decisions; entity writes go through the node surface (ADR-0043),
// because a decision is a node of its own type since ADR-0118 (it was a label carrying
// `data.type = 'decision'` before, which is why these used to call createLabel).
// Supersession is the one exception: an edge plus a status on the far end is a single act
// the server owns, not two calls a client makes in sequence.
export const getDecisions = (params = {}) => api.get('/decisions', { params }).then(r => r.data)
export const exportDecision = (id) => api.get(`/decisions/${id}/export`).then(r => r.data)
// A decision's state is the node's `status` column (ADR-0130), and the read shape still
// calls it `decision_status` — the name every caller, the share page and the assistant
// were written against. The translation happens here, once, rather than at each call
// site: sent as a data key it is refused, and before the guard existed it was accepted
// as an inert key while the column the decision surfaces read stayed empty.
const decisionBody = ({ name, decision_status, ...rest }) => ({
  ...(name !== undefined ? { title: name } : {}),
  ...(decision_status !== undefined ? { status: decision_status } : {}),
  ...(Object.keys(rest).length ? { data: rest } : {}),
})
export const createDecision = (projectId, form) =>
  createNode({ type: 'decision', container_id: projectId, ...decisionBody(form) })
export const updateDecision = (id, form) => updateNode(id, decisionBody(form))
export const deleteDecision = (id) => deleteNode(id)
export const supersedeDecision = (id, supersededId) =>
  api.post(`/decisions/${id}/supersedes/${supersededId}`).then(r => r.data)
export const unsupersedeDecision = (id, supersededId) =>
  api.delete(`/decisions/${id}/supersedes/${supersededId}`).then(r => r.data)
export const getDecisionsGoverning = (nodeId) => api.get(`/nodes/${nodeId}/decisions`).then(r => r.data)
export const linkDecisionToWork = (id, nodeId) =>
  attachNodeEdge(id, { target_id: nodeId, rel_type: 'governs' })
export const unlinkDecisionFromWork = (id, nodeId) => detachNodeEdge(id, nodeId, 'governs')
// Decision -> decision (ADR-0127). Same generic edge surface as `governs`: `supersedes`
// is the only relation with a write endpoint of its own, and it earns it because the edge
// and the far end's status are one act. These two change nothing but the edge.
// `conflicts_with` is declared symmetric, so the server treats the reverse row as this
// same edge — the client never has to guess which end holds it.
export const linkDecisionRelation = (id, otherId, relType) =>
  attachNodeEdge(id, { target_id: otherId, rel_type: relType })
export const unlinkDecisionRelation = (id, otherId, relType) => detachNodeEdge(id, otherId, relType)

// Goals — reads stay on /goals (enriched: per-project breakdown + subtree progress);
// writes go through the generic node/edge surface (ADR-0041 step c). A goal is a
// container node, and its linked projects are `goal -> project` `contains` edges.
// `tz_offset` (minutes east of UTC) decides when a goal's date is over: at the end of
// that day where the reader is, not at midnight UTC.
export const getGoals = (params = {}) =>
  api.get('/goals', { params: { tz_offset: -new Date().getTimezoneOffset(), ...params } }).then(r => r.data)

// Current project links of a goal: outgoing `contains` edges whose target is a project.
const goalProjectIds = async (goalId) =>
  (await getNodeEdges(goalId))
    .filter(e => e.source_id === goalId && e.rel_type === 'contains' && e.target?.type === 'project')
    .map(e => e.target_id)

export const createGoal = async ({ title, description = null, target_date = null, project_ids = [] }) => {
  const node = await createNode({ type: 'goal', title, status: 'active', due_date: target_date, data: { description } })
  for (const pid of project_ids) await attachNodeEdge(node.id, { target_id: pid, rel_type: 'contains' })
  return node
}

export const updateGoal = async (id, { project_ids, target_date, description, ...rest }) => {
  const patch = { ...rest }
  if (target_date !== undefined) patch.due_date = target_date
  if (description !== undefined) patch.data = { description }
  const node = Object.keys(patch).length ? await updateNode(id, patch) : null
  if (project_ids !== undefined) {
    // Reconcile the goal -> project `contains` edges to match the requested set,
    // leaving any tasks the goal holds directly untouched.
    const current = await goalProjectIds(id)
    const next = new Set(project_ids)
    const currentSet = new Set(current)
    for (const pid of current) if (!next.has(pid)) await detachNodeEdge(id, pid, 'contains')
    for (const pid of project_ids) if (!currentSet.has(pid)) await attachNodeEdge(id, { target_id: pid, rel_type: 'contains' })
  }
  return node
}

export const deleteGoal = (id) => api.delete(`/nodes/${id}`, { _silent: true })

// What a goal keeps score from: everything it `contains` directly, projects and tasks alike.
export const getGoalWork = async (goalId) =>
  (await getNodeEdges(goalId))
    .filter(e => e.source_id === goalId && e.rel_type === 'contains' && e.target)
    .map(e => ({ id: e.target_id, title: e.target.title, type: e.target.type }))

// The goal sheet saves in one go (ADR-0181): the sentence, the date, the state, and which
// work is attached. `attach` / `detach` are node ids; everything else is optional.
// Whoever calls these says what went wrong in its own words, in place (the sheet, the
// bar on the page), so the generic toast is switched off: one failure, one message.
const QUIET = { _silent: true }
export const saveGoal = async ({ id, title, target_date, status, attach = [], detach = [] }) => {
  const patch = {}
  if (title !== undefined) patch.title = title
  if (target_date !== undefined) patch.due_date = target_date
  if (status !== undefined) patch.status = status
  const node = id
    ? (Object.keys(patch).length ? (await api.patch(`/nodes/${id}`, patch, QUIET)).data : { id })
    : (await api.post('/nodes', { type: 'goal', status: 'active', ...patch }, QUIET)).data
  for (const other of detach) await api.delete(`/nodes/${node.id}/edges`, { ...QUIET, params: { target_id: other, rel_type: 'contains' } })
  for (const other of attach) await api.post(`/nodes/${node.id}/edges`, { target_id: other, rel_type: 'contains' }, QUIET)
  return node
}

// Saved Filters
export const getSavedFilters = (projectId) =>
  api.get('/saved-filters', { params: projectId ? { project_id: projectId } : {} }).then(r => r.data)
export const createSavedFilter = (data) => api.post('/saved-filters', data).then(r => r.data)

// Bulk Operations
export const bulkUpdateTasks = (projectId, data) =>
  api.post(`/projects/${projectId}/tasks/bulk-update`, data).then(r => r.data)

// Import / Export
export const exportTasks = (projectId, format = 'json') =>
  api.get(`/projects/${projectId}/tasks/export`, { params: { format } }).then(r => r.data)
export const importTasks = (projectId, data) =>
  api.post(`/projects/${projectId}/tasks/import`, data).then(r => r.data)

// Settings
export const getSettings = () => api.get('/settings').then(r => r.data)
export const updateSystemSettings = (data) => api.put('/settings/system', data).then(r => r.data)
export const updateLlmSettings = (data) => api.put('/settings/llm', data).then(r => r.data)
export const changePassword = (data) => api.post('/settings/change-password', data).then(r => r.data)
export const getPreference = (key) => api.get(`/settings/preferences/${key}`).then(r => r.data)
export const setPreference = (key, value) => api.put(`/settings/preferences/${key}`, { value }).then(r => r.data)

// Backup
export const getBackupStatus = () => api.get('/backup/status').then(r => r.data)
export const runBackup = () => api.post('/backup/run').then(r => r.data)
export const exportBackup = () => api.get('/backup/export', { responseType: 'blob' })
export const downloadBackupFile = (filename) => api.get(`/backup/download/${filename}`, { responseType: 'blob' })
export const restoreBackupFile = (file) => {
  const form = new FormData()
  form.append('file', file)
  form.append('confirm', 'replace')
  return api.post('/backup/restore', form).then(r => r.data)
}
export const restoreServerBackup = (filename) => {
  const form = new FormData()
  form.append('confirm', 'replace')
  return api.post(`/backup/restore/${filename}`, form).then(r => r.data)
}

// Analytics
export const getAnalyticsOverview = () => api.get('/analytics/overview').then(r => r.data)
export const getAnalyticsHeatmap = (params = {}) => api.get('/analytics/heatmap', { params }).then(r => r.data)
export const getAnalyticsBurndown = (cycleId) => api.get('/analytics/burndown', { params: { cycle_id: cycleId } }).then(r => r.data)
export const getCycleBurndown = (cycleId) => api.get('/analytics/cycle-burndown', { params: { cycle_id: cycleId } }).then(r => r.data)
export const getAnalyticsVelocity = (projectId) => api.get('/analytics/velocity', { params: { project_id: projectId } }).then(r => r.data)
export const getAnalyticsStatusTrend = (projectId, days) => api.get('/analytics/status-trend', { params: { project_id: projectId, days } }).then(r => r.data)
export const getEstimationCalibration = (params = {}) => api.get('/analytics/estimation-calibration', { params }).then(r => r.data)
export const getEstimateSuggestion = (rawEstimate, projectId) => api.get('/analytics/estimate-suggestion', { params: { raw_estimate: rawEstimate, project_id: projectId } }).then(r => r.data)

// Share (public, no auth — uses plain axios to avoid the auth interceptor).
// One door for every shareable node (ADR-0073); the server dispatches on the token's
// node type. `/share/node/...` is the *data* path — the page it feeds is /share/n/:token
// and the two must stay distinct (ADR-0071).
export const getShareData = (token) =>
  axios.get(`/share/node/${token}`, { withCredentials: true }).then(r => r.data)
export const postShareProjectNote = (token, payload) =>
  axios.post(`/share/node/${token}/notes`, payload, { withCredentials: true }).then(r => r.data)
export const postShareTaskNote = (token, taskId, payload) =>
  axios.post(`/share/node/${token}/tasks/${taskId}/notes`, payload, { withCredentials: true }).then(r => r.data)
// Public read-only Q&A assistant (ADR-0098). Plain fetch, not axios: SSE needs the raw
// response body stream. `credentials: 'include'` carries the PIN session cookie, same as
// the rest of this door; no Authorization header — the token (+ PIN) is the credential.
export async function streamShareChatMessage(token, messages, onEvent) {
  const resp = await fetch(`/share/node/${token}/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
  })
  if (!resp.ok || !resp.body) {
    const detail = await resp.json().catch(() => null)
    throw new Error(detail?.detail || `Share chat request failed (${resp.status})`)
  }
  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      try {
        onEvent(JSON.parse(line.slice(6)))
      } catch { /* a partial frame is not an error worth aborting the stream for */ }
    }
  }
}
// Identity and project share controls are the generic node ones below — there is no
// entity-shaped copy of any of them (ADR-0070, ADR-0073).

// Graph type registries (ADR-0033)
export const getNodeTypes = () => api.get('/graph-types/nodes').then(r => r.data)
export const createNodeType = (data) => api.post('/graph-types/nodes', data).then(r => r.data)
export const updateNodeType = (key, data) => api.patch(`/graph-types/nodes/${key}`, data).then(r => r.data)
export const deleteNodeType = (key) => api.delete(`/graph-types/nodes/${key}`)

// Generic node share facade (ADR-0039, ADR-0070) — every share write for every
// shareable type, identity and project included.
export const rotateNodeShareToken = (id) => api.post(`/nodes/${id}/share/rotate-token`).then(r => r.data)
export const setNodeSharePin = (id, pin) => api.post(`/nodes/${id}/share/set-pin`, { pin }).then(r => r.data)
export const clearNodeSharePin = (id) => api.delete(`/nodes/${id}/share/pin`).then(r => r.data)
export const setNodeShareExpiry = (id, expires_at) => api.post(`/nodes/${id}/share/set-expiry`, { expires_at }).then(r => r.data)
export const setNodeGuestNotes = (id, allowed) => api.post(`/nodes/${id}/share/set-guest-notes`, { allowed }).then(r => r.data)
export const getNodeShareViews = (id) => api.get(`/nodes/${id}/share-views`).then(r => r.data)
// What visitors asked the public read-only Q&A assistant on this node's share page (ADR-0098).
export const getNodeShareChatLog = (id) => api.get(`/nodes/${id}/share-chat-log`).then(r => r.data)
// Which data keys belong to a feature rather than the user (ADR-0074). Served, not
// mirrored here — a second copy of a vocabulary is exactly what ADR-0056/0058 cost.
// One door for the whole field vocabulary (ADR-0132): the managed keys the editor must
// hide, plus the kinds/stores/columns a declaration may name. Served, never mirrored.
export const getFieldVocabulary = () => api.get('/graph-types/fields/vocabulary').then(r => r.data)
export const getEdgeTypes = () => api.get('/graph-types/edges').then(r => r.data)
// Which relations a node of this type can actually be an end of, and which way round
// (ADR-0150). Derived server-side from the same predicate the write path enforces, so
// the picker never re-implements the endpoint rules — the client asking the question
// itself is how it came to offer nine relations on a node that could use two.
export const getRelationOptions = (nodeType) =>
  api.get(`/graph-types/edges/options/${nodeType}`).then(r => r.data)
export const createEdgeType = (data) => api.post('/graph-types/edges', data).then(r => r.data)
// The PATCH route has existed since ADR-0079 with no client function, so a relation's
// endpoint declarations could be written by an API caller and by nothing a person could
// click (ADR-0150). Built-ins refuse the frozen fields at the door (ADR-0121).
export const updateEdgeType = (key, data) => api.patch(`/graph-types/edges/${key}`, data).then(r => r.data)
export const deleteEdgeType = (key) => api.delete(`/graph-types/edges/${key}`)

// Generic graph nodes (ADR-0033)
// `status` is comma-separated and takes the literal `none` for a NULL status; `sort` is
// one of position/recent/created/title. `query` matches a title substring or, from eight
// characters, an id prefix — the explorer prints ids, so it has to accept them back
// (ADR-0153).
export const getNodes = (type, query, { unfiled, limit, offset, status, sort } = {}) => {
  const params = {}
  if (type) params.type = type
  if (query) params.query = query
  if (status) params.status = status
  if (sort) params.sort = sort
  if (unfiled) params.unfiled = true
  if (limit) params.limit = limit
  if (offset) params.offset = offset
  return api.get('/nodes', { params }).then(r => r.data)
}
// `{total, status: [{value, count}], loose}` under the same narrowing. The total is the
// honest denominator a capped page cannot supply; the status list is served rather than
// mirrored because there is no fixed vocabulary to mirror (ADR-0056): a task, a project
// and a decision have three different state machines, and a custom type has whatever
// has been written into it. Each count leaves its own filter off, so it is the size of
// the set you would get by switching to it.
export const getNodeFacets = ({ type, query, status, unfiled } = {}) => {
  const params = {}
  if (type) params.type = type
  if (query) params.query = query
  if (status) params.status = status
  if (unfiled) params.unfiled = true
  return api.get('/nodes/facets', { params }).then(r => r.data)
}
// Both id-batched reads share one server cap (`MAX_IDS`, 200, `services/ancestry.py`).
// A caller asking about more than that silently got an answer for a prefix of its
// list, and a missing entry does not read as "you asked for too much" — it reads as
// "this node lives nowhere" / "this node is connected to nothing", which are claims.
// Chunking lives here so the cap is honoured once, for every caller.
const ID_BATCH = 200

// Batched for the same reason ancestry is: the caller is a page of rows, and one
// request per row is how a list ends up not asking at all (ADR-0094).
export const getEdgeCounts = (ids) => {
  const list = [...new Set((ids || []).filter(Boolean))]
  if (list.length === 0) return Promise.resolve({})
  const batches = []
  for (let i = 0; i < list.length; i += ID_BATCH) batches.push(list.slice(i, i + ID_BATCH))
  return Promise.all(
    batches.map(batch => api.get('/graph/edge-counts', { params: { ids: batch.join(',') } }).then(r => r.data))
  ).then(parts => Object.assign({}, ...parts))
}
export const getNode = (id) => api.get(`/nodes/${id}`).then(r => r.data)
export const getNodeEvents = (id) => api.get(`/nodes/${id}/events`).then(r => r.data)
export const getContainedTasks = (id) => api.get(`/nodes/${id}/contained-tasks`).then(r => r.data)
// The other half of a container's children: the containers below it, each with the
// task rollup of its own subtree (ADR-0065). Server owns the rollup rule.
export const getContainerSubtree = (id) => api.get(`/nodes/${id}/subtree`).then(r => r.data)
export const getGraphMap = ({ types, includeData } = {}) => {
  const params = {}
  if (types?.length) params.types = types.join(',')
  if (includeData) params.include = 'data'
  return api.get('/graph/map', { params }).then(r => r.data)
}
// Where nodes live and whose they are (ADR-0094). Batched by id: the caller is always a
// list (a header asking about one node, a dashboard asking about every card it draws), and
// one-per-node would have made the dashboard's question cost a request per project.
export const getAncestry = (ids) => {
  const list = [...new Set((ids || []).filter(Boolean))]
  if (list.length === 0) return Promise.resolve({})
  const batches = []
  for (let i = 0; i < list.length; i += ID_BATCH) batches.push(list.slice(i, i + ID_BATCH))
  return Promise.all(
    batches.map(batch => api.get('/graph/ancestry', { params: { ids: batch.join(',') } }).then(r => r.data))
  ).then(parts => Object.assign({}, ...parts))
}
export const createNode = (data) => api.post('/nodes', data).then(r => r.data)
export const updateNode = (id, data) => api.patch(`/nodes/${id}`, data).then(r => r.data)
export const deleteNode = (id) => api.delete(`/nodes/${id}`)
export const getNodeEdges = (id) => api.get(`/nodes/${id}/edges`).then(r => r.data)
export const attachNodeEdge = (id, data) => api.post(`/nodes/${id}/edges`, data).then(r => r.data)
export const detachNodeEdge = (id, targetId, relType) =>
  api.delete(`/nodes/${id}/edges`, { params: { target_id: targetId, rel_type: relType } })

// Unfiled tasks (zero project membership; ADR-0032/0033)
export const getUnfiledTasks = () => api.get('/tasks/unfiled').then(r => r.data)
export const fileTaskIntoProject = (taskId, projectId) => api.post(`/tasks/${taskId}/memberships/${projectId}`).then(r => r.data)

// ── Assistant (ADR-0089) ──────────────────────────────────────────────────
// These lived twice, as a private `axios.create({ baseURL: '/api' })` plus its
// own auth interceptor inside both the Assistant page and the floating panel.
// A second instance is a second set of rules: neither copy passed through the
// response interceptor above, so an assistant write was never queued offline
// and an error never reached the toast stack.
export const getAssistantConversations = (q) =>
  api.get('/assistant/conversations', { params: q ? { q } : {} }).then(r => r.data)
export const getAssistantConversation = (id) =>
  api.get(`/assistant/conversations/${id}`).then(r => r.data)
export const createAssistantConversation = () =>
  api.post('/assistant/conversations').then(r => r.data)
export const deleteAssistantConversation = (id) => api.delete(`/assistant/conversations/${id}`)

/**
 * Send a message and read the SSE reply.
 *
 * `fetch`, not the axios instance, because this response is a stream — but the
 * URL and the auth header are resolved here, beside every other call, so the
 * two chat surfaces cannot drift on either. `onEvent` receives each decoded
 * event; malformed frames are skipped rather than aborting the stream.
 */
export async function streamAssistantMessage(conversationId, content, onEvent) {
  const token = localStorage.getItem('auth_token')
  const resp = await fetch(`/api/assistant/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ content }),
  })
  if (!resp.ok || !resp.body) {
    throw new Error(`Assistant request failed (${resp.status})`)
  }
  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      try {
        onEvent(JSON.parse(line.slice(6)))
      } catch { /* a partial frame is not an error worth aborting the stream for */ }
    }
  }
}
