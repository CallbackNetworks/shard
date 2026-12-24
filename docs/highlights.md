# Shard — Project Highlights

Shard is a personal multi-identity task management platform built for developers and power users. Below are the features that set it apart.

## Everything, in one list

- **Multiple views**: Board (kanban with WIP limits), table, Gantt chart, and calendar per project
- **Time tracking**: Inline start/stop timer on tasks with elapsed time display
- **Overview in three angles**: the one thing to do next, every project with what is late in it, and the list behind every number
- **LLM assistant**: Built-in AI chat with tool use (Claude, OpenAI, or stub), including batch task creation
- **Real-time sync**: WebSocket live updates + offline queue with IndexedDB
- **Cycles/sprints**: Time-box work into named cycles with progress tracking
- **Labels & decisions**: Color-coded tags and structured decision records per project
- **Comments & attachments**: Threaded markdown comments, file upload/download (max 20 MB)
- **Recurring tasks**: Daily, weekly, monthly, or custom-interval recurrence
- **Task templates**: Reusable structures with subtasks and labels
- **Analytics**: Activity heatmap, burn-down charts, velocity, status trends, and identity-level charts
- **Outbound notifications**: Webhooks (HMAC-signed) and emails with retry backoff
- **Public share pages**: Per-identity shareable pages with optional PIN protection and expiry
- **Command palette**: Fuzzy search across tasks and projects (`Ctrl+K` / `Cmd+K`)
- **Keyboard shortcuts**: Single-key and chord navigation (`?` for help)
- **Search**: Full-text search with pluggable backend
- **Bulk operations**: Multi-select tasks for batch status/priority/pin changes
- **Data import**: Trello JSON, Linear JSON, and GitHub Issues import with auto label creation
- **Weekly digest**: Scheduled email summary with per-project progress and top active projects
- **PWA support**: Installable progressive web app with offline caching and service worker
- **Saved filters & JSON import/export**: Bookmark filters, move data in/out
- **Multi-database**: SQLite (default), PostgreSQL, or MySQL
- **Optional auth**: Password-protect the UI; leave unset for local use

The rest of this page describes the ones worth more than a line.

---

## 1. Bidirectional GitHub / GitLab Issue Sync

Shard bridges external issue trackers with your personal task board — issues flow in, completions flow out.

**Inbound sync (issues → tasks):**
Point your GitHub or GitLab repository's webhook at Shard, and every issue opened, edited, or closed automatically becomes a task in your project.

```
POST /webhook/issues/{project_id}
```

Setup:
1. In GitHub/GitLab, add a webhook URL: `https://your-shard.example.com/webhook/issues/<project-id>`
2. Select **Issues** events
3. Shard auto-detects the provider from request headers (`X-GitHub-Event` / `X-GitLab-Event`)
4. New issues create tasks; edits update the title/description; closed issues mark tasks as done
5. Label-based status detection: issues labeled "In Progress" or "WIP" map to `in_progress`

**Outbound sync (tasks → issues):**
When you mark a Shard task as done, the linked GitHub/GitLab/Gitea issue is automatically closed via API.

Setup:
1. Create an integration of type `issue_sync` for the project
2. Store your GitHub/Gitea PAT or GitLab token in the integration's `secret` field
3. When a synced task transitions to `done`, Shard calls the provider API to close the issue

**Self-hosted Gitea / GitHub Enterprise:** Gitea and GHE expose the same REST shape as github.com, so outbound closure and CI/CD dispatch work against them too. The API base is auto-derived from the issue's host (any non-github.com host resolves to `{host}/api/v1`, Gitea's mount). To target a custom path such as GHE's `/api/v3`, set the integration's `url` to an explicit API base (any URL containing `/api/`). See [ADR-0010](adr/0010-gitea-github-compatible-api-base.md).

**Why this matters:** You get a unified view of all your work — GitHub issues, GitLab issues, and standalone tasks — in one board, with completions reflected back to the source.

### GitHub PR Linking

On the same webhook endpoint, Shard also handles `pull_request` events:

- **PR opens:** Shard parses the PR body for `Fixes #N`, `Closes #N`, `Resolves #N` references and appends a PR link to the matching task's description
- **PR merges:** All referenced tasks are automatically marked as `done`
- **No duplicate links:** If a PR link is already in the description, it won't be added again

Setup: add `Pull requests` to the same webhook you configured for Issues — Shard auto-detects the event type from headers.

---

## 2. Data Import from External Tools

Migrate your existing tasks from other tools with one API call:

| Source | Endpoint | What it imports |
|--------|----------|-----------------|
| **Trello** | `POST /projects/{id}/import/trello` | Cards with name, description, labels, due dates, closed state |
| **Linear** | `POST /projects/{id}/import/linear` | Issues with title, description, state, priority (1-4), labels, assignees |
| **GitHub Issues** | `POST /projects/{id}/import/github` | Issues with full external linking (provider, ID, URL for bidirectional sync) |

All importers auto-create labels that don't exist yet and return a summary: `{"imported": N, "skipped": N, "errors": [...]}`.

---

## 3. Critical Path Analysis

For projects with task dependencies, Shard computes the critical path — the longest chain of dependent tasks that determines the minimum project duration.

```
GET /analytics/critical-path/{project_id}
```

Returns:
- Ordered list of task IDs on the critical path
- Per-task timing: earliest start, latest start, slack (float time)
- Total project duration in minutes
- Cycle detection: gracefully reports if dependencies form a loop

Useful for identifying which tasks, if delayed, will delay the entire project.

---

## 4. SLA / Aging Alerts

The background scheduler monitors tasks for staleness:

- **3+ days stuck in `in_progress`:** Priority auto-escalated to `high` (logged as `task.sla_escalated`)
- **7+ days stuck:** `task.overdue` notification fired to all configured integrations
- **De-duplication:** Tasks already escalated in the last 7 days are not re-escalated
- Only `in_progress` tasks are affected — `todo` and `done` are ignored

No configuration needed — runs automatically every hour as part of the scheduler loop.

---

## 5. Weekly Digest Email

In addition to the daily summary, Shard sends a weekly digest on a configurable day:

- **Content:** Tasks completed this week, tasks created, overdue count, per-project progress, top 5 most active projects
- **Schedule:** Configurable via `DIGEST_DAY` env var (0=Monday through 6=Sunday, default: Monday)
- **Recipients:** All active email-type integrations (same as daily summary)

---

## 6. Multi-Identity Architecture

Unlike team-oriented tools, Shard is built for individuals who wear multiple hats. Each identity (work, side project, freelance, open source) gets its own namespace with:

- Independent project grouping and color-coded avatar
- Separate public share pages (`/s/:token`) with optional PIN protection and expiry
- Per-identity analytics and activity feeds
- iCal feed export per identity

This lets you manage your full-stack engineer job, your open-source library, and your freelance gig without context-bleeding.

---

## 7. AI Agent Integration (MCP + External API)

Shard is designed as an AI-native platform. Any LLM agent (Claude Code, OpenCode, custom agents) can manage tasks programmatically.

- **External API v1** — full REST API with API key auth, scoped permissions (`read`/`write`/`admin`), and per-project key scoping
- **MCP Server** — 20 tools available via Model Context Protocol (stdio or HTTP transport), so Claude Code or any MCP-compatible agent can query, create, and update tasks in natural conversation
- **Agent identity tracking** — `X-Agent-Id` header ties activity to specific agents in the audit log
- **Event subscriptions** — agents register callback URLs to receive webhooks on task/project events (`POST /api/v1/subscriptions`)
- **Rate limiting** — sliding window (120 req/min per key) protects against runaway agents
- **Tools schema endpoint** — `GET /api/v1/tools-schema` returns all tools in OpenAI function-calling format for self-discovery

**Built-in LLM assistant:** The web UI includes a chat interface powered by Claude, OpenAI, or a stub provider, with tool use for creating tasks, analyzing workload, and batch operations.

---

## 8. CI/CD Webhook Integration

Every task gets a unique callback URL. Point your CI/CD pipeline at it and task status updates automatically when builds pass or fail.

- **Auto-detection:** GitHub Actions, GitLab CI, Jenkins, Drone CI, and Bitbucket Pipelines are recognized from request headers — no configuration needed
- **Build history:** Each webhook event is logged with commit SHA, branch, build URL, duration, and test summary
- **Signature verification:** Supports GitHub HMAC-SHA256, GitLab token, and generic HMAC signatures
- **Replay protection:** Optional timestamp-based rejection of stale webhook deliveries
- **Outbound notifications:** When tasks complete, Shard fires webhooks (with HMAC signing) or sends emails to configured integrations
- **Retry with backoff:** Failed outbound deliveries are retried about once an hour, five attempts in all

---

## 9. Workflow Automation Engine

Define rules that trigger on any change to the graph and execute actions automatically:

- **Triggers:** `node.created`, `node.updated`, `node.deleted`, `edge.added`,
  `edge.removed` — every node type, not only tasks (ADR-0049, ADR-0055)
- **Conditions:** Filter by what the subject *is* (status, priority, labels, assignee,
  type, role) and by what just *happened* to it (which field moved, which relationship,
  which end of it, what was at the far end)
- **Actions:** Auto-assign, change status, change priority, add labels, send an
  integration event — and every value box knows what belongs in it: a picker where the
  set is closed, the labels and events that actually exist where it is open, and a live
  count of how many integrations would receive an event before the rule is saved
- **No chaining:** a rule's own writes are dispatched with rules disabled, so a rule can
  never trigger another one
- **Dry run:** Test a rule against any node before activating — it reports what each
  action would actually do, and says so when the answer depends on the change itself

---

## 10. Customizable Dashboard

The dashboard opens on the one task that most needs you, over a landscape built from your late work:

- **Widget toggle:** Show/hide any section (due this week, briefing, agent tasks, live signals)
- **Server-persisted preferences:** Widget configuration survives across devices
- **Time tracking:** Inline start/stop timer on every task with elapsed time display
- **While you were away:** the Activity page tells what agents, CI and rules did since you left, what needs you first (ADR-0179)

---

## 11. Multiple Project Views

Each project supports four synchronized views:

| View | Use case |
|------|----------|
| **Board** (Kanban) | Visual workflow with WIP limits per column |
| **Table** | Sortable, filterable spreadsheet view with inline editing |
| **Gantt** | Timeline visualization with date-range dependencies |
| **Calendar** | Due-date-centric monthly view |

All views share the same filter, search, and bulk-action capabilities.

---

## 12. Offline-First with Real-Time Sync

- **WebSocket live updates:** Changes broadcast instantly across all open tabs
- **Offline queue:** When disconnected, mutations are queued in IndexedDB and auto-synced on reconnect
- **Visual indicator:** Bottom-center badge shows offline status and pending mutation count

---

## 13. Full-Stack Docker Architecture

Everything runs in Docker with hot-reload — no host-level dependencies:

- **Multi-database support:** SQLite (default), PostgreSQL, or MySQL — switch with one env var
- **Production-ready:** Separate multi-stage `Dockerfile.prod` per service, with the production compose file generated by the deploy pipeline — Nginx reverse proxy, optimized builds, and health checks
- **CI/CD pipeline:** GitHub Actions runs lint, tests, security audits, builds images, and deploys — all inside Docker
- **Alembic migrations:** Schema migrations with SQLite batch-mode compatibility

---

## 14. Developer Experience

- **Command palette** (`Ctrl+K` / `Cmd+K`): fuzzy search across tasks, projects, and navigation
- **Keyboard shortcuts:** Single-key (`c`, `n`, `/`, `?`) and chord (`g→h`, `g→a`) navigation
- **Markdown everywhere:** Task descriptions, comments, and agent notes support full GitHub-flavored markdown
- **Bulk operations:** Multi-select tasks for batch status, priority, or pin changes
- **Saved filter views:** Bookmark complex filters per project
- **JSON import/export:** Move project data in and out easily
- **Recurring tasks:** Daily, weekly, monthly, or custom-interval recurrence with auto-generation
- **Task templates:** Pre-built task structures with subtasks and labels for repeatable workflows
