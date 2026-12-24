# The Overview

The home screen collects everything asking for your attention. The important thing
to know about it: **it is not a report you read and leave. Every number and every
line on it is a way to reach the thing it names.**

![The Overview](/guide/01-overview.png)

It has three angles, along the top: **Now**, **Projects** and **Tasks**.

## Now

The page opens on **one thing to do**, in large type: the task that most needs you,
why it needs you, and which project it is in. Click it to go there.

Beside it wait the four that come next. Click one and it becomes the large one, and
the picture turns to its project. The row is still an ordinary link, so a middle-click
opens the task in a new tab. Press **J** and **K** anywhere on the page to move through
them, and **Enter** to choose.

## The mountains

The picture is made from your own work. The line along the bottom is time, ending at
today. Every task that is late raises the ground a little at the day it was due, so
**a mountain is a pile-up, and the taller it is the more is stuck there**. Each project
stands on its own row.

The project being talked about is lit, and the orange stretch on the line below shows
how far back its late work goes. Click another mountain to see that project's work
instead; press **Esc** or *Back to all projects* to return.

The same work always draws the same mountain, so you can learn to recognise it. If you
rarely set due dates, the ground is built from when each open task was written down.

The first time each day the ground takes a few seconds to form. On a device that
cannot draw it, everything else on the page works the same.

## The numbers

At the top right: how many tasks are **late**, how many **failed**, and how many are
**due this week**. Each one is a link to exactly the tasks it counted. The number and
the list are worked out by the same rule, so they always agree.

### What counts as one

**A task and its subtasks are one piece of work.** If a task is planned in four steps
and three of them are late, that is one late task, not four. The list says so beside
its name: *3 of 4 subtasks late*.

So a subtask that is late makes the task it belongs to late, even when that task's own
date is still ahead. The same goes for one that failed. A task is counted as late or as
failed, never as both.

### What "overdue" means

Past its due date, and not finished and not failed. That is the definition
everywhere in the app — the Overview, Analytics, the emails, the API all use it. A
failed task is not late; it is failed, and it is counted under failed instead.

"Due this week" starts where overdue stops: due between now and seven days from now.
A task is one or the other, never both.

## How the next thing is chosen

Every open task gets at most one reason to need you, checked in this order:

1. **Late** — past its due date. The label says how many days.
2. **Failed** — it was tried and did not work.
3. **Due soon** — due within the week.
4. **In progress** — someone has started it.
5. **High** — high priority, with none of the above.

The first reason that fits wins, so a task appears once, under the most pressing
thing true of it. Late work is listed most-recently-late first: something that
slipped last week is more likely to still matter than something 200 days gone.

Each reason gets a few rows before the next one takes over, so a failed task is
never buried under a pile of overdue ones. "See all" under the list opens every
task that has a reason. A task goes by the most pressing thing true of it or of
anything still open under it.

A task opens **inside its project**, with that row scrolled to and
briefly highlighted. If a filter on the project page would have hidden it, the
filter relaxes — you asked to see that specific task, and seeing it matters more
than a narrowing you set an hour ago.

## Projects

The second angle, **Projects**, is a row for each project, the ones in trouble first.

![Every project as a row](/guide/28-overview-projects.png)

Each row says whose the project is, how much of it is done, and how many tasks in it are
late or failed. The thin line is what it finished over the last eight weeks, adding up
from the left. All the lines are on the same scale, so a taller one is more work, and a
project that finished nothing has no line.

Click **Done**, **Late** or **Failed** above the columns to put the list in that order.
*Done* puts the least finished first.

Projects with no tasks yet, and archived ones, wait behind a line at the bottom. Click
*Show them* to see them.

*New project* is here too, or press **N** anywhere. To archive or delete a project, open
it and look under *More*.

## Tasks

The third angle, **Tasks**, is the list behind every number.

![The Overview narrowed to late work](/guide/02-overview-overdue.png)

Choose which tasks along the top. Each choice shows how many there are before you press
it. *Needs attention* is everything with a reason to need you; *Nobody on it* is open
work with no person or agent on it or on any of its subtasks.

A number on the Analytics page opens this list too, holding exactly what it counted:
*Unfinished*, or *Open over a month*. That choice is on the row only while it is chosen;
press it again to let go of it. If the number was about one project, the list is too, until
you press *Show everything* at the top.

Work held by something inside a project, a team or an area for example, counts as the
project's too. Its row says where it is, *in Frontend Squad*, and opens that list.

On the right, choose the order: by project, by owner, or by date. By date is one long list
with the oldest first, which answers "what has waited longest?".

What you chose lives in the web address. So it survives a page reload, the browser's
Back button undoes it, and you can send the link to someone else and they will see
the same list.

## The bar along the bottom

Beside the time, on all three angles, are the things waiting on other pages: decisions
still marked "proposed", goals that will miss their date at the pace of the last weeks,
and how many tasks were finished since you were last here. Each is a link, and one that
has nothing to say is not shown.

If you have a focus set, the whole page follows it, the bar included. A line under the
tabs says which focus it is, with *Show everything* beside it.

## The rail down the left

The menu is grouped by what you are doing, with a gap between groups:

- What is happening now: the Overview, the Hierarchy page, activity, analytics
- Thinking it through: goals, decisions, templates, the assistant
- The plumbing: integrations, automation rules, delivery logs, API keys
- The raw graph: the data explorer and item types
- Identities, this guide, settings

The button at the bottom folds the menu down to icons.

Two things are deliberately **not** in the menu.

**Which project you want** is a choice, not a fixed destination — so it lives in the
palette (`G` then `P`) rather than as a permanent row per project.

**Identity focus** is one control with as many values as you have identities, so it
sits in its own slot above the menu rather than adding a row each time you make one.
The menu's height should not be a function of how much data you have put in.
