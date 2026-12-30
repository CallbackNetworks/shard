# ADR-0198: A share page names the work that changed and says how a sprint stands

## Status
Accepted

## Date
2026-12-28

## Context
Two parts of the share page were still from before the redesign.

**Activity** listed the activity log. A line said `task.status_changed ×2` where the log had
nothing written, an English sentence on a Chinese page where it had, and never which task.
Forty lines were sent, automation's included, under a count of them and a line of how busy
each day was. The payload also carried each line's `actor` and `detail`, which name
API keys and agents, to anybody holding the link.

**Burndown and velocity** were small pictures with words of 9 to 11px in a grey nobody could
read. They said nothing in words. A sprint past its end stopped there: work finished late was
never counted, and one that had moved nothing by then was not drawn at all.

The prototype went through two rounds with three reviewers (somebody sent a link, an art
director, an interface designer) before the owner approved it.

## Decision

### 1. Activity says what became of the work
`services/share_changes.py` reads the facts from where they are kept (a status change from
the log, a new task from the task, a comment from the comment) and sends a task, what
happened to it and when, newest first, 80 at most: `changes: {events, cut}`. The words are the
page's own. `recent_activity` is gone from the payload; a new key was taken so that a page
opened before the change shows no section rather than a wrong one.

- Neither who nor how is sent.
- Only work still on the link is named. A deleted task has nothing left to open, and one
  moved to another project is no longer this visitor's to read.
- Work that was over when it was written down is not new, as in the pile (ADR-0184).
- Comments are listed only where the page shows them (guest notes on).
- Decisions are not listed: a proposal would read as decided, and the page has a section for
  them.
- A status given back is told too ("Put back").

`utils/shareChanges.js` folds the list into the reader's own days. A task is told once a day,
under where that day left it. `ShareChanges` draws a day, what happened, and the titles; five
of a kind and then a number, and about a screen of days at a time. There is no picture: when
it was busy is the strip of days in Analytics.

A list that was cut short ends in the middle of a day. That day is left out when the days
after it fill a screen. Otherwise it stays, and its button gives no number. What
is before the cut is fetched when it is asked for (ADR-0201).

### 2. Sprints say how they stand
The server sends facts, not days: `analytics.sprints` is what the sprint took on and when each
finished task of it was finished (`analytics_admin.cycle_facts`), in place of `burndown`.
`utils/sprint.js` counts the days by the reader's clock.

- One sentence: "Sprint 13: 8 of 13 tasks done, 7 days left, 3 tasks behind." Behind is how
  many more are unfinished than an even pace would have left.
- Under it the line of what was left, in the style of the pile, with the pace that ends it on
  time. A line that never moved, or has fewer than three days, is not drawn.
- A sprint that ran over counts the work finished after its end and goes on to today, with a
  notch at the end date. Before, its count disagreed with the project's own.
- The sprints before it are a row each, a dash a task, six at most. Where one of them took on
  more than 60 tasks, that project's rows are bars in two parts.
- Several projects are in the order of what ends next, then what ran over, has no end, or has not
  begun. On a wide page they stand in two columns, each put into the shorter one, and those
  with a picture come before those without.

### 3. Nothing late is said only where something could be
"No task is past its due date" is on the top of the page only when a shared task has a due
date. It used to say that nothing was overdue above a sprint that had run over.

## Consequences
- `BurndownChart`, `VelocityChart`, `SvgTooltip` in `components/charts/`, `ShareActivityFeed`
  and `useScrollReveal` are removed. `/analytics/burndown` and its v1 twin stay.
- The share assistant reads the same payload, so it can name the tasks too, and no longer sees
  who made a change.
- `bulletin.new_status` is public, since two services now read a status off a log line.
- Updates by project (ADR-0197) counts what was done to tasks that were later deleted, and
  Activity does not name them, so a row can say "3 days ago" where Activity has nothing. Since
  ADR-0199 both read one list, folded into days by the server.
- A row did not open its task at first. It opens in place now, to what the link already said
  about that task in its project (`TaskDetails`), and how it stands where that is no longer
  what the row says. A row with nothing more behind it is not a button. A subtask says which
  task it is part of, and no more of it is sent than before.
- The page reads its data again every half minute. The list stands still while one of its rows
  is open or the keyboard is in it, and takes the news after that, so nothing moves under
  somebody who reads or writes there. A note not sent yet is kept while the page is open.
- Follows ADR-0179 (whose hand an `actor` is), ADR-0184, ADR-0195 and ADR-0197.
