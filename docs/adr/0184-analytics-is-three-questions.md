# ADR-0184: Analytics is three questions, each with an answer

## Status
Accepted

## Date
2026-12-24

## Context
The Analytics page held four large numbers, an activity heatmap, a burndown, a velocity
chart, a status trend and a calibration table, and left the reader to work out what any of
it meant. Three of them already had a better home: the numbers are the Overview's
(ADR-0183), the daily activity is the Activity page's (ADR-0179), and burndown belongs to a
cycle, whose own panel on the project page draws it. The status trend was wrong: it
counted every past day by the status its tasks have *today*.

What nothing in the app answered were the questions the recorded dates can answer: is more
coming in than going out, how long does work take once it is written down, and how far off
are the estimates.

A prototype went through several rounds with three reviewers (somebody using it for real,
an art director, an interface designer). Nearly every fault they found was the same one: a
sentence worked out one way beside a number worked out another. The owner approved the
prototype and the removal of the old charts.

## Decision
**Three angles, one question each**, on the desk the Activity, Goals and Overview pages
stand on. `?view=` holds which.

- **Is it piling up.** How many tasks were unfinished, week by week for half a year. Under
  the line, what came in (up) and what was finished or failed (down), a dash a task.
- **How long it takes.** The share finished by a given age, and under it a tick for every
  task still open, by its age.
- **Are your estimates right.** What was said beside what it took, a row a task, the
  furthest off first, and what to plan for next time.

`services/work_history.py` works all of it out, and the page only puts it into words, as on
the Goals page (ADR-0181). It is one report, `work-history`, on both API doors and in the
MCP `get_analytics` tool.

**The rules that keep a sentence and its numbers together:**

- Only top-level tasks count (ADR-0183), over everything under a project. Finish dates are
  read off the activity log. A task closed before the log began has no date, so it counts on
  neither side, and the page says how many there are.
- Unfinished = written down − finished − failed. The headline *is* that subtraction over the
  last four weeks. With a failed task in it the word is "closed" and not "finished", in the
  headline and in the table beside it, or the two would not add up.
- The curve is a Kaplan–Meier estimate. An open task counts for the days it has had, and a
  failed one leaves on the day it failed. An average of finished tasks alone would call a
  backlog nobody touches fast.
- "Past a month, hardly anything gets finished" needs five tasks that got that old and a
  view of at least two months. Without the second, ten tasks of thirty-one days said it.
- Fewer than five tasks are told one by one, with no curve.
- One ratio stands behind every word about estimates: all the time taken over all the time
  said. When long tasks (over two and a half hours) and short ones differ by fifteen points
  or more, with three of each and one group more than ten per cent off, the headline is
  about the worse group and the plan goes by the same groups. A project with fewer than
  three falls back to everything and says so.

**One project at a time.** A row in the table, or `?project=`, narrows all three angles, and
Back lets go. The table's last line adds up the projects that do not fit, and opens them in
the height the table already has, so the picture does not move. A project inside
another is in both rows, so each row names the projects it is `inside`, and that line counts
no task twice.

**A curve is read like a slider**, with the arrow keys, a pointer or a finger. The reading
goes in the line under the headline. Only the headline is a live region, so it is not read
out at every step.

**A number opens the list it counted.** The Overview's task list gained `?only=open`,
`?only=month_old` (open for over thirty days, by the task's own age) and `?project=`, which
narrows it to one project. The two slices stand on the row only while they are chosen, so
the Overview keeps the row it had, and pressing one again lets go of it.

**One download**: the table behind the picture on screen, as CSV. A title that starts like a
formula is written as text, because a spreadsheet would run it.

## Consequences
- The old page's charts are gone, with `StatCard`, `StatusTrendChart`, `ActivityHeatmap` and
  ten chart components nothing had used since ADR-0183. `BurndownChart` and `VelocityChart`
  stay with the share page. The reports they read stay on both doors.
- Velocity over all cycles is no longer drawn for the owner. The Cycles tab compares two
  cycles at a time, and the share page and the API still have the whole series.
- The age rule has two copies, `MONTH` on the server and `OLD_DAYS` in
  `utils/workUnits.js`. A link that says 41 has to open 41 rows, so change both.
- SQLite sends a time without a zone, which a browser takes for local time. The client reads
  it as UTC when it works out an age. At the edge of a month that is one task more or less.
- The weeks were 26 times 168 hours back from the moment of reading. They are whole days of the
  reader's since the note in ADR-0199, so "since Dec 1" is all of Dec 1.
- An instance that recorded few finish dates sees little here until it has some, and the
  page says that instead of drawing it.
- `burndown` and `cycle-burndown` still date a finished task by `updated_at`, so editing one
  afterwards moves its finish. That was so before this change and is not fixed by it.
