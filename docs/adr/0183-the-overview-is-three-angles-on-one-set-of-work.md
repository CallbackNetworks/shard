# ADR-0183: The Overview is three angles on one set of work

## Status
Accepted

## Date
2026-12-24

## Context
ADR-0176 gave the Overview its opening scene and left everything under it as it was: a
deck of eight tabs (Now, Projects, Tasks, My Work, Progress, Health, Compare, Charts) and,
on Now, four widgets that could be hidden and dragged between two columns (Due This Week,
Briefing, Live Signals, Agent Workload). The owner asked whether some of the widgets were
still the old ones. They were, and looking at them as a whole showed two problems.

**The same facts, many times.** Progress, Health, Compare and the Projects tab were four
drawings of one table: how much of each project is done, and what in it is late or failed.
Charts drew the activity the Activity page now tells (ADR-0179) and the counts the
Analytics page holds. Briefing listed goals and decisions that have their own pages, and
Live Signals was the activity log again. Due This Week was a slice of the task list.

**The same word, two rules.** ADR-0068 settled that a project's size is its top-level
tasks, because a task and its subtasks are one piece of work. How much of it was *late* or
*failed* went on counting every row. So a project that was "8 of 12 done" could say "7
late" when four pieces of work were, and one parent planned in four late steps was five of
the owner's late tasks. It also buried the ranking: the steps of one task took the places
of five different ones.

A prototype went through four rounds with three reviewers (somebody using it for real, an
art director, an interface designer) before the owner saw it and approved both changes.

## Decision
**Three angles, on the desk the Activity and Goals pages stand on.** `?tab=` holds which.

- **Now** is the scene alone, filling the screen.
- **Projects** is one row per project, the ones in trouble first: whose it is, what it
  finished over the last eight weeks as a thin line, how much is done, what is late, what
  failed. The last three are what the list can be ordered by. All lines are on one scale,
  and a project that finished nothing has none. Projects without tasks have nothing to say
  in any column, so they wait behind one closing line, as archived ones do.
- **Tasks** is the list behind every number. Each filter shows its count before it is
  pressed (ADR-0154) and is made by the predicate the count was made by (ADR-0147). It can
  be put in order by project, by owner or by date.

A still bar along the bottom points at what waits elsewhere, as counts that are links:
decisions waiting, goals that will miss their date, what was finished since the owner left.

The five other tabs, the four widgets and *Configure widgets* are gone. The old `?tab=`
values redirect to the angle that answers them now. Deleting a project moved from every row
of the list to the project's own menu, beside archiving.

**One unit of work is a task and everything under it.** A top-level task stands for its
subtasks. While it is open it is as pressing as the most pressing thing in it, itself
included: late, then failed, then due this week, in progress, high. A late subtask is not
lost, it is counted on its parent, and the row says "3 of 4 subtasks late". A unit is late
or failed and never both. The days late are the task's own when it is late itself, and the
oldest late subtask's otherwise. A finished parent has nothing left to press.

The alternative was to count top-level tasks by their own date and ignore what is under
them. That is simpler and hides work, which is what ADR-0094 was about.

The rule is `services/work_units.py` and, because the Overview filters what it already has
loaded, `utils/workUnits.js`; mirrored case tables hold the two together, as ADR-0175 did
for the ranking. Every surface that reports *how many* are late reads it: the Overview,
`/next-up`, a project's own page, `/api/v1` project stats and summary, the identity stats,
the analytics overview, the assistant's summary and the public share page. The analytics
overview also counts top-level tasks for its totals now; it was the last one counting
subtasks beside their parents.

Listings keep their own policy: a project page still draws every subtask as a row, the
emails and the activity bulletin still name the task that is late.

**A project's work is all of it.** A project's size has covered the containers under it
since ADR-0065, while the Overview and `/next-up` listed only what a project holds
directly, so a row could say "5 of 9" over a list of seven, and work one level down was
never next. Project reads now carry that work as `nested_tasks`, a slim row each with the
name of the container that holds it, and every count and list takes both. `tasks` stays
what the project's own board draws. A task two projects reach is filed under the one that
holds it.

**Finished per project, per day** is one report, `finished-by-project`, on both API doors
and in the MCP `get_analytics` tool. It is dated by the log the way a goal's climb is
(ADR-0181), over the same tasks "8 of 12" counts.

## Consequences
- Numbers change. On the development data the Overview's late count went from 84 to 81 and
  failed from 9 to 8; a project planned in subtasks changes more. An agent reading
  `/next-up` sees fewer items, each with `subtasks` and `reason_date` added.
- Work in containers below a project can now be late on the Overview, where it was not seen
  before. Such a row opens the list of the container that holds it, with the row
  picked out, since the project's board does not draw it.
- A project's mountain is still raised by every late row, so it can be taller than its
  count suggests. The mountain is a picture of when work piled up, not of how many.
- `by_status` in project stats and `failed` in the v1 summary are breakdowns by the
  status column and add up to the total, so they can differ from the failed count here.
- The two halves of the rule can drift if only one is edited; one of the case tables fails.
- The saved widget layout (`dashboard-widgets`, `dashboard-widget-order`) is no longer read.
  Rows already stored stay where they are and do nothing. The endpoint listing the widgets
  is removed; it named widgets that had not existed for months.
- What each agent has assigned to it is no longer on one screen. The Tasks list names who
  is on each task, the Activity page tells what agents did, and the API keys page flags a
  key that has gone quiet.
- `/api/identities/hub-stats` and `/api/api-keys/agents/summary` lost their only caller in
  the app. They are kept, since they answer correctly and removing them is a separate act.
