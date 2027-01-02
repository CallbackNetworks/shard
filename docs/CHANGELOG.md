# Changelog

What changed between versions, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the numbering follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Shard is versioned in one place — `backend/pyproject.toml` — and the running instance
reports it at **Settings → System Status** and in `GET /settings`. Quote that number in
a bug report; an image tag alone (`selfhost`, `latest`) does not identify a build.

Upgrading a self-hosted instance is `scripts/upgrade.sh`. It applies schema migrations,
which `docker compose up -d --build` on its own does not — see
[ADR-0136](adr/0136-an-install-has-an-upgrade-path-and-a-version.md).

## [Unreleased]

### Changed
- **A webhook cut off by a restart is sent again by itself, once** (ADR-0203), as Shard starts.
  It used to wait for somebody to press Resend. Emails, tests, and anything older than a day
  still do.
- **Every webhook carries an id**, in `X-Shard-Delivery`. It is the same when the notification is
  sent again, so a receiver can tell a repeat from a new one.
- **From a day in "Updates by day" to its work.** On a share page, press a day in the strip,
  or reach it with the arrow keys, and "See this day in Activity" goes to what was updated.
- **Activity on a share page goes back further** (ADR-0201). "Show earlier" fetches what was
  updated before the newest 80, and every day with updates in "Updates by day" leads to its
  tasks. "Back to Analytics" beside that day goes back to the strip.
- **The numbers in the Hierarchy list line up.** Every row, on a share page too, ends with its
  number; what is late or failed besides is said with the name.
- **A row pressed in the Hierarchy list stays under your finger.** The words over the list change
  length with what is picked, and the list used to move with them, or go behind them on a phone.
- **The lines beside the Hierarchy list are lines on an ordinary screen too.** A bundle of them ran
  together into a grey block; each now has a pixel and a gap of its own, on a share page as well.
  Where there are too many for that, a project's lines are one band.
- **"Updates by project" on a share page shows when each project was updated.** An update is a small
  hill on its own day, updates close together pile up, and where there were none only the ground is
  left. The lines are thin and lit like the mountains. A busy project's row is taller and no longer
  presses the others flat, and a week without updates says so when it is read.
- **A share page counts what waits for work it does not show** (ADR-0202). A task held up by
  another project looked free to start on a link to one project. It now says "waits for 1 task
  not shared here", and one that work elsewhere needs says that too. What a subtask waits for
  is counted as well. Nothing about the work outside is named, and its ids are no longer sent.
- **Failed work is no longer said to be ready to start**, in what waits for what, on your own
  Hierarchy page and on a share page.
- **A panel on a share page no longer covers the sentence under the mountains.** The name and the
  words wrap in what the panel leaves of the page; where that is too narrow for them, they are not
  drawn. A name longer than three lines no longer shows the top of a fourth.
- **The mountains stand on a plain** (ADR-0200), on the Overview and on a share page. The
  lines that draw a mountain run on across the flat ground, fainter, and fade out at the
  edges.
- **The name of the chosen project is clear of the hills behind it** (ADR-0200). Where a
  higher mountain is behind it, the name stands over that one too, tied to its own summit by
  a line. Other names go to the left of their summit when there is no room on the right.
- **The Analytics section of a share page says how the work went** (ADR-0197). It opens
  with the picture on your own Analytics page: how much was left unfinished over up to 26
  weeks, and what came in and left. When two or more of the shared projects were updated in
  those weeks, each of them has a row under it, the one updated last first: a line for how
  often it was updated each week, with a layer in it for every day that had updates. Point
  at or tap a week to read it. They replace the status flow and the timeline.
- **Activity on a share page names the work** (ADR-0198). It says by day which tasks were
  finished, failed, were started, were put back, are new or were commented on. It used to show the lines of
  the log, some of them an event's internal name. An underlined task opens in place, to what
  the link says about it. What a task needs first and what it is needed for are said in
  those words, and a task the link does not show is left out rather than called "Unknown".
  **The page's data no longer carries who made a change**, which could name an API key or an
  agent.
- **Sprints on a share page say how they stand** (ADR-0198): how much is done, the days left
  and how many tasks behind, over a line of what was left each day. One that ran past its end
  is shown up to today with the work finished late. The sprints before it are a dash a task.
  They replace the burndown and velocity charts.
- The top of a share page says that no task is past its due date only when a task has one.
- **The year of days on a share page holds still**, its month names keep apart on a phone,
  and it says the same numbers at every width. A finger or the arrow keys read a day off it.
- **Updates on a share page are counted from what Activity lists** (ADR-0199): work still on
  the link, a task once a day, by the visitor's own days. A deleted task, a new title or date
  and an automatic escalation no longer count.
- On a phone too narrow for the names of all the sections, the bar of a share page shows the
  one being read and opens the rest. A name is no longer cut.
- **"Is it piling up" counts whole days** (ADR-0199), on the Analytics page and on a share
  page. "Since Dec 1" is all of Dec 1, so it no longer misses a task that Activity lists for
  that day. `work-history` takes `tz_offset` and says where the four weeks begin (`recent_from`).
- On the Analytics page, pressing anywhere else or Escape lets go of the week being read.
- **Ask is on the top line of a share page at every width** (ADR-0196). The button that
  floated at the bottom right of a phone, over the ends of rows, is gone; once the top of
  the page has scrolled away, Ask is at the right end of the bar of sections. An open
  panel keeps a strip at its top with Close on it.
- **A share page follows the window.** Making the window too small for the single screen
  closes an open section panel and takes the page, and the keyboard, to that section.
- **A shared project's mountain is the one on its own page** (ADR-0195). Where a mountain
  stands depends on all of the owner's projects, which a share link does not show, so the
  page drew one of its own. The server now places it (`land` on the share payload and on
  each project in it) and the page draws it there. A single shared project is smaller
  than before and rarely in the middle.
- **The Structure section of a share page reads like the Hierarchy page**: where the
  unfinished work is and what waits for what, as rows under one sentence. Picking a row
  lights what it touches. The section is there only when it has something to say. The
  treemap of parcels and the zoomable map are gone.
- **A container's page says what it holds and how that stands** (ADR-0193). `/c/{id}`
  opens with one sentence for everything inside (late, failed, in progress, done of
  total), lists the containers one level down as rows with how much is done and how much
  is late or failed, and lists the tasks filed there directly only when there are any,
  most pressing first. Share and Relations open from the top right. The table view is
  gone: a row opens its task and the board changes its status, including for a task that
  is in no project, whose changes the table used to drop. A project's page lists the
  containers under it the same way.
- A container's page and the rows of what is inside it name the kinds Shard ships in the
  interface language (組織, 角色, 專案, 目標; "Persona" for an identity in English), as the
  Hierarchy page does. A user-defined type keeps its own label.
- `GET /nodes/{id}/subtree` (and `/api/v1/nodes/{id}/subtree`) adds `late`, `failed` and
  `in_progress` to the node and to each child, counted as units of work (ADR-0183).
- Days beside a date are counted on the calendar: a task due in four days less an hour
  reads "Due in 4 days", not 3, and a late task is the same number of days late on the
  Overview, a board, a project's list, the Hierarchy page and a share page. A row whose
  words come from a late subtask shows that subtask's date.
- On a phone the assistant's button is in the top row, between the tour and the bell,
  instead of floating in the bottom right corner, where it covered the last column of a
  list while it was scrolled. The three buttons now sit on one line, the button stays in
  place while the assistant is open and closes it, and the open panel runs edge to edge.
  Desktop is unchanged (ADR-0192).
- A failed test says why in the delivery page's own words ("Test not delivered. Could not
  connect.") instead of the error text the server caught, and a test mail no longer reads
  "Test sent (HTTP )". `POST /integrations/{id}/test` adds `why` (the reason as the
  delivery log names it) and, when the target sent a readable answer, `said`; `error`
  stays as it was. The line says "Testing..." while a test is out, and is cleared when
  the integration is saved.
- A 401 or 403 from a target reads "Authentication rejected", not "API key rejected": an
  integration may sign in with a bearer token, a password or a header of its own, and
  "API Keys" is the name of Shard's own keys.
- **A test is not a notification** (ADR-0190). Pressing Test still logs the attempt, but it
  no longer counts in how an integration stands: `GET /deliveries/summary` leaves tests out
  of `sent` and reports their number as `tests`, a failed test is not tried again, and
  `retry-all` skips it. A failed test used to turn a healthy integration to "latest
  notification not delivered". A rule can no longer fire an event named `test` (422).
- **An integration's card says in one line whether it arrives** (ADR-0189): how it stands,
  why, and a link to its rows on the delivery page. It is the delivery page's own reading,
  so the two cannot disagree. The success-rate line and the folding table of recent
  deliveries are gone from the card; retry and the filters are on the delivery page.
- The Activity and Goals pages stand back far enough that the whole range is inside the
  frame; the nearest mountain used to be cut in half by the right edge.
- Email notifications are logged as deliveries (ADR-0188). The delivery page reads an email
  integration like any other place: arrived means the mail server took it, a refused mail
  is tried again on the webhook schedule, and one with no recipients or no mail server is
  given up at once with that reason. The "not logged" board is gone. `why` gains `mail`,
  `nomail` and `nobody`; a disabled email integration is `kind: off`.
- **The light theme reaches the pages with a picture** (ADR-0187). Overview, a project's
  header, Hierarchy, Activity, Analytics, Goals, Webhook Logs and the login page were dark in
  both themes; in the light theme they are now on paper, with the mountain drawn in ink.
  The dark theme keeps every colour it had. The public share page stays dark.
- **The mountain is drawn in lines alone**, in both themes: its faces no longer take a light
  of their own, which made the near mountain read as a solid.
- Light theme: the faintest text colour is darker (it was 4.33:1 on the page), and the API
  example on the API Keys page is readable (it was pale blue on white).

- The Overview is three angles on the same work: the one thing to do next, every project
  with what is late in it, and the list behind every number. The Progress, Health, Compare,
  Charts and My Work tabs and the four widgets are gone; old links to them redirect.
- **Late and failed counts change.** A task and its subtasks count once: a late or failed
  subtask counts on its parent, and one is late or failed, never both. Work held by
  containers inside a project now counts and ranks with the project's own. This reaches
  `/api/v1/next-up`, project stats, the summary, the analytics overview and share pages
  (ADR-0183).
- The Analytics page asks three questions and answers each in a sentence: is work piling up,
  how long does it take, are your estimates right. Pick a project and all three are about it.
  The four numbers, heatmap, burndown, velocity and status trend are gone from this page. A
  cycle's burndown is on the project's Cycles tab, and every report stays in the API (ADR-0184).
- The Hierarchy page answers two questions: where the work is, one line for each unfinished
  task from the organization through the persona to its project, and what waits for what,
  with the task to start on. A project that belongs to somebody but is not filed under them
  can be filed there from the page, and that can be undone. The four drawing styles, zoom,
  search, filters and the six numbers are gone. Share pages keep their map (ADR-0185).
- The Webhook Logs page says whether notifications arrive: one line for each integration
  over two weeks, broken where delivery stopped, with which integration, since when, why and
  what can be done. The log of every delivery is its second tab. The old table, its status
  filter and the Refresh button are gone (ADR-0186).
- **Resending changes.** `POST /integrations/{id}/retry-all` (both APIs, MCP
  `manage_integration`) sends the last two weeks' undelivered notifications oldest first and
  stops at the first failure; its result adds `stopped`, `remaining` and `why`.

### Removed
- `GET /api/identities/hub-stats` and `GET /api/api-keys/agents/summary` (ADR-0194). No
  page has read either since the Overview became three angles (ADR-0183), and neither was
  part of `/api/v1` or the MCP server. A project's counts are on `GET /api/v1/summary` and
  `/api/v1/projects/{id}/stats`; the tasks assigned to an agent key are on
  `/api/v1/projects/{id}/tasks?assigned_to=`.

### Fixed
- **Names over the mountains keep clear of each other.** A name in Chinese was taken for half as wide
  as it is, and could run into the next name or the mark of a summit. Small names also keep clear of
  the corners around the mountain that is lit, and are placed again when their typeface arrives late.
- **A Chinese headline that begins with a quoted name starts at the left edge** with the lines under
  it, on a share page and in dialogs too.
- **A share page zoomed in or on a small screen.** What a chart says of the week or day being
  read stays in sight while the chart is scrolled. The line at the top is "Read only" where
  the whole of it would take two lines.
- **Analytics.** A line no longer ends between a number and its unit ("5 / months"), and the
  keyboard outline of a chart in a window about 1000 wide stands round its words instead of on
  them.
- **The Overview on a phone held sideways.** The land takes a strip instead of the whole
  height, so the task that needs you is on the first screen; everything along the top is one
  line, and no mountain's name stands behind it. The same goes for any window under 500px high.
- **Asking about a part of a share page works again.** Drawing a box over the page had come
  to select the Ask box itself, so every question went out about "true". It takes the
  projects, tasks and decisions it is drawn over, mountains and closed decisions included,
  and nothing that is behind an open side panel.
- **Names over the mountains hold still.** The name a mountain shows under the pointer no
  longer flickers on the lower half of the summit, stays inside the picture at its right
  edge, and the other small names make room for it.
- **Asking on a share page with a keyboard.** The keyboard is back in the question after
  choosing a part of the page, and stays there while an answer comes. Escape closes one thing
  at a time: it no longer also lets go of a chart being read behind the box, and while a word
  is being composed (Chinese, Japanese) it belongs to the input method. Every link and button
  shows the page's own outline, and the hint in the box is easier to read.
- **The Overview no longer lights the wrong mountain.** A project whose tasks have all failed
  has no open work and so no mountain. When the sentence was about such a project, the
  picture lit another one and put its name over it. Now none is lit,
  and a phone shows the latest months with a name or two to press.
- **The mountains on the Overview no longer jump.** With a project chosen, the first change of
  theme or window size moved the picture 30px down, up to 90px in a narrow window. The band
  of words under it no longer shrinks when another project is chosen. Where longer words need
  more room, the mountains glide up with its edge, and no month name is covered.
- With reduced motion on, choosing a mountain threw the whole picture off the screen for one
  frame, seen as a flicker.
- On the Overview between 769 and 900px wide, the words under the picture left room for the
  menu twice and were squeezed into the right half.
- On a share page, a project's name or a month in the picture is no longer cut in two by
  the edge of an open panel, Tab stays in an open panel and on Ask, Escape closes Ask
  before the panel under it, and a folded row in the Structure list says it is closed to
  a screen reader (ADR-0196).
- On a phone narrower than about 375px the Overview's sentence was printed over the Tasks
  tab. It now stands under the tabs there (ADR-0192).
- **A batch that fails half way no longer keeps its first half** (ADR-0191). With an
  integration listening for `task.created`, an import, `tasks/bulk`, a duplicated cycle or
  the assistant's batch committed after each task, because the notifier committed its own
  rows. Notifications of a batch are now written with it and sent once it is saved; if it
  fails, nothing is saved and nobody is told.
- Testing a webhook integration said "Test sent (HTTP )" or "Failed:" with nothing after it.
  The answer now carries the status code and, when it failed, the reason.
- `GET /api/v1/deliveries` with no integration named returned every delivery to a
  container-scoped key. It now returns only those of integrations the key may read.
- **The share page is dark all the way through.** With the light theme remembered by the
  browser, its status chart took the paper blue and crimson (2.5:1 on the dark ground) and
  the page behind it was white. State and priority colours and the ground are now pinned.
- A project's month labels under its mountain are readable on a phone (the shade lay over them).
- A focused select or text field shows a ring, not only a slightly darker border.
- On a phone, Tab no longer walks through the closed menu's links before reaching the page.
- The share page's status chart has readable axis and legend text (it was 8–9px at under 3:1).
- The rail marks the page you are on with `aria-current`, and sets it a weight heavier in
  the light theme, where ink against muted ink is a smaller step than it is in the dark.
- On a phone, text scrolled up to the menu, tour and bell buttons goes under a band of the
  page's ground instead of showing through them; the menu button is square and solid like
  the other two.
- `docs/local-setup.md` lists the routes the app has now.
- **The mountain's far slopes are lines again, not dashes.** With the faces gone, a line that
  dropped below the faintest level broke into ticks on every slope facing away.
- **A progress bar is never orange.** A bar at half or less was orange whether or not anything
  was late; orange means late. It is now a neutral grey.
- **An address that is not a page says so** instead of showing an empty frame, and `/hierarchy`
  goes to the Hierarchy page.
- Light theme: boards on Activity, Goals and Analytics have their hairline (the entrance
  animation was clipping it off), Hierarchy's board is a white slab like the others, and the
  eight-week chart on Activity no longer has the mountain running behind its words.
- Activity's eight-week chart described its bars by colour ("white is you"), which was wrong on
  paper; it now says which side of the line is whose.
- Overview on a phone: a long project name above the mountain is cut with an ellipsis.
- **A page tour takes the keyboard with it.** Opening one moves focus into its bubble, so Tab
  reaches Skip, Back and Next; closing it, by Escape or a button, returns focus to where it
  was. Before, focus stayed on the compass button and was lost on Escape.
- **A burn-down no longer moves a finished task to the day it was last edited.** `burndown`
  and `cycle_burndown` read the day a task was marked done from the activity log, as the
  goal forecast does, and fall back to `updated_at` only for a task the log never saw.
- **Tasks can no longer be made to wait on each other in a ring.** Adding a `depends_on`
  that would close a loop (A waits on B, B on C, C on A) is refused with 400 at every door:
  the app, `/api/v1`, the generic edge endpoint and the assistant. Rings stored before this
  stay as they are; Hierarchy and the critical path still cut them.

- The status trend counted every past day with today's statuses, so work showed as finished
  before it was. It is now read back from the activity log, on share pages, in
  `/api/v1/analytics/status-trend` and in MCP `get_analytics`. Without a project it
  also counts a task and its subtasks once, like every other total.
- A notification resent by hand and delivered was still retried by the scheduler later. It
  no longer is.
- A notification interrupted by a restart stayed pending for good with no way to send it.
  It now reads as unconfirmed and can be resent.
- The docs gave a retry schedule of 1, 5, 30, 120 and 360 minutes. Retries run about once
  an hour, five attempts in all; the docs now say so.

### Added

- `GET /deliveries/summary` (internal, `/api/v1`, MCP `list_deliveries(summary=true)`): every
  integration with its deliveries of the last two weeks, each with a `state` and a `why`.
  Delivery rows carry the same two fields, and `status` accepts a comma-separated list.
- `work-history`, the report behind the Analytics page, on `/api/v1/analytics/work-history`
  and in MCP `get_analytics`.
- A number on the Analytics page opens the Overview's task list with exactly what it counted:
  what is unfinished or open for over a month, for everything or for one project.
- Published images. `docker compose -f docker-compose.selfhost.yml pull` with
  `SHARD_IMAGE_PREFIX=callbacknetwork/shard` installs a build CI already tested, instead
  of compiling one locally. A version tag names one build forever; `latest` follows
  `main` (ADR-0137). Publishing them is its own CI job, so a public-registry failure
  cannot block a deploy.

### Added

- The project is mirrored to **[github.com/CallbackNetworks/shard](https://github.com/CallbackNetworks/shard)**,
  where issues and pull requests are welcome. GitHub runs the full check suite on its own
  runners with no configuration; publishing and deploying skip themselves there.
- `scripts/upgrade.sh` stops the app and snapshots the database before migrating, keeps
  the last five, and prints the command that restores one (ADR-0140).
- `scripts/diagnose.sh` — one command that collects what a bug report needs: version,
  container status, schema revision, the names of the settings you have set (never their
  values), and recent logs.
- [Concepts](concepts.md) — what nodes, roles, identities, containers and decisions mean,
  for somebody meeting the app for the first time.

### Changed

- **Self-hosted data lives in Docker volumes**, not in `./data` and `./uploads` beside
  the compose file (ADR-0139). Docker seeds a volume from the image, which owns its own
  directories, so the stack starts on any host regardless of the uid running it, and
  `SHARD_UID`/`SHARD_GID` are gone. Copy your data out with **Settings → Backup** or by
  tarring the volume — see the README. *Anyone who installed before this has data in
  `./data`: move it in with `docker run --rm -v shard-selfhost_shard-data:/to -v "$PWD/data:/from" alpine cp -a /from/. /to/` before starting the new version.*

### Fixed

- **The documented install failed on a fresh clone.** `./data` and `./uploads` are
  gitignored bind-mount targets, so Compose asked the daemon to create them and they
  came out root-owned; the backend runs as uid 1000 and died with "unable to open
  database file". The directories are tracked now (contents still ignored), and
  `SHARD_UID`/`SHARD_GID` cover a host whose user is not uid 1000 (ADR-0138). CI now
  performs the documented install on every push, so it cannot break unnoticed again.

### Changed

- The self-host compose names its images `<prefix>-backend` / `<prefix>-frontend` rather
  than `<prefix>/backend`, because a Docker Hub repository has no nested path. A bare
  clone that builds locally is unaffected.

## [1.0.0] — 2026-08-31

First tagged release. The application has been in daily use for months; what this tag
adds is the ability for somebody else to run it, upgrade it, and say which version they
are on.

### Added

- `scripts/upgrade.sh` — build, migrate, restart, in that order, for a self-hosted
  instance. The migration step is the one that cannot be skipped and had no home
  outside the deploy pipeline (ADR-0136).
- The running version is served by `GET /settings` (both API doors) and shown on the
  Settings page, read from `backend/pyproject.toml` rather than copied into a constant.
- This changelog.

### Changed

- CI asks for its runner by repository variable (`CI_RUNNER` / `CD_RUNNER`) instead of a
  hardcoded self-hosted label, and publishing/deploying is gated on a registry being
  configured. A fork with no configuration runs the full check suite on hosted runners
  and skips the deploy jobs (ADR-0135).
- `.claude/mcp.json` no longer carries an absolute path from one machine, so registering
  the stdio MCP server works in any checkout.

### Notes for anyone arriving from the outside

- Shard is **single-user per instance**: one shared password, no accounts, no tenants.
  Running one each is the intended shape, not many people sharing one (ADR-0117).
- The 130-odd ADRs under `docs/adr/` are the reasoning behind most of the code. They are
  written in a mix of English and Traditional Chinese.
