# Visual Tour

A guided look at Shard — a personal, multi-identity task platform with a dark,
high-density "mission control" aesthetic.

**These images are generated, not curated.** `scripts/screenshots.sh` drives the
running dev stack with Playwright and writes both this directory and
`frontend/public/guide/`, which is the copy the in-app guide (`/guide`) serves.
Two copies of one capture, because `frontend/Dockerfile.prod`'s build context is
`./frontend` — an image under `docs/` can never reach the SPA build (ADR-0148).

Regenerate after any change that alters a layout:

```bash
docker compose up          # the stack must be running
scripts/screenshots.sh
```

---

## Overview

One thing to do, in large type, over land made of the work that is late: each task
raises the ground at the day it was due, so a mountain is a pile-up (ADR-0176). The
four after it wait beside it, and a bar along the bottom points at what waits on the
other pages (ADR-0183).

Every number and every line on it is a way to reach the thing it names (ADR-0147).

![Overview](screenshots/01-overview.png)

**Projects** is a row for each, the ones in trouble first, with a line for what it
finished over the last eight weeks.

![Every project as a row](screenshots/28-overview-projects.png)

Clicking a number opens **Tasks**, narrowed to what that number counted. Every choice
shows its size before it is pressed, and lives in the URL, so it survives a reload and
can be handed to someone else.

![Overview narrowed to overdue work](screenshots/02-overview-overdue.png)

---

## Project views

The same tasks, five ways. The view and the filters live in the URL, so a filtered
board can be bookmarked and shared.

### List
![Issue list](screenshots/03-project-issues.png)

### Board (kanban with WIP limits)
![Board](screenshots/04-project-board.png)

### Timeline (Gantt with dependencies)
Dashed connectors are `depends_on` edges; subtasks are indented under their parent
rather than hidden.

![Timeline](screenshots/05-project-timeline.png)

### Calendar
![Calendar](screenshots/06-project-calendar.png)

### Table
![Table](screenshots/07-project-table.png)

---

## Analytics

![Analytics](screenshots/08-analytics.png)

---

## Structure

Who has the work: one line for each unfinished task, from the organization through the
persona to its project. A dashed one belongs to somebody but is not filed under them
(ADR-0185).

![Where the work is](screenshots/09-structure-map.png)

What waits for what, and the task to start on.

![What waits for what](screenshots/29-what-waits.png)

---

## Decisions

Decision records are their own node type with their own relations — `supersedes`,
`governs`, `requires`, `conflicts_with` — filed under the ancestry they live in
(ADR-0118, ADR-0126, ADR-0127, ADR-0128).

![Decisions](screenshots/10-decisions.png)

The graph view is deterministic rather than a force layout: column zero is the
foundations, following an arrow rightwards follows a premise to its conclusion, and
governed work sits below (ADR-0128).

![Decision graph](screenshots/22-decisions-graph.png)

---

## Goals and templates

A goal's progress is computed from every project linked to it, so it cannot disagree
with the projects it is made of.

![Goals](screenshots/20-goals.png)
![Templates](screenshots/21-templates.png)

---

## Cycles

![Cycles](screenshots/19-project-cycles.png)

---

## Activity

What happened while you were away, told as a bulletin over each project's own mountain:
what needs you is at the top, before anything has moved (ADR-0179). The other angles are
hour by hour, who does the work, and the full log.

![Activity](screenshots/11-activity.png)

---

## Assistant

Provider-agnostic and switchable at runtime: Claude, OpenAI, or any endpoint
speaking either protocol (ADR-0096, ADR-0097).

![Assistant](screenshots/12-assistant.png)

---

## Automation and integrations

![Workflow rules](screenshots/13-workflow-rules.png)
![Integrations](screenshots/14-integrations.png)

Every delivery is logged and retried about once an hour, because a webhook's failure mode is
silence (ADR-0085). The page draws one line for each integration and says which one is not
being reached, since when and why (ADR-0186).

![Webhook deliveries](screenshots/23-webhook-logs.png)

---

## Sharing

A read-only public page for a project or an identity, optionally behind a PIN and an
expiry date. It carries the project's decision records too, because the person most
likely to ask "why is it like this?" is the one who was not in the room (ADR-0120).

![The public share page](screenshots/25-share-page.png)

---

## Identities

![Identities](screenshots/15-identities.png)

---

## The graph itself

Node types are editable data, not a fixed list in the code. A type declares roles
and fields, and the roles are what the engine reads (ADR-0074, ADR-0119, ADR-0132).

![Item types](screenshots/16-item-types.png)
![Node explorer](screenshots/17-node-explorer.png)

---

## Agents and the API

Anything reachable in the browser is reachable with an API key or over MCP — a
capability that is browser-only is treated as a defect (ADR-0084, ADR-0085).

![API keys](screenshots/24-api-keys.png)

---

## Settings

![Settings](screenshots/18-settings.png)

---

## Finding your way

`Ctrl-K` searches everything; `G` then `P` turns the same box into a project
switcher, most recently visited first (ADR-0067).

![The command palette](screenshots/26-command-palette.png)

The in-app guide is a chapter per module, and its sidebar lists every one of the
eighteen page tours with a tick beside the ones already taken (ADR-0148, ADR-0152).

![The guide](screenshots/27-guide.png)
