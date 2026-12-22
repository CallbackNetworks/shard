# The Overview

The home screen collects everything asking for your attention. The important thing
to know about it: **it is not a report you read and leave. Every number and every
line on it is a way to reach the thing it names.**

![The Overview](/guide/01-overview.png)

## The first screen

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
**due this week**. Each one is a link to exactly the tasks it counted.

![The Overview narrowed to overdue work](/guide/02-overview-overdue.png)

The page says which slice you are looking at, with *Clear* beside it. The number and
the list are worked out by the same rule, so they always agree.

That narrowing lives in the web address. So it survives a page reload, the browser's
Back button undoes it, and you can send the link to someone else and they will see
the same filtered view.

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
task that has a reason.

A task opens **inside its project**, with that row scrolled to and
briefly highlighted. If a filter on the project page would have hidden it, the
filter relaxes — you asked to see that specific task, and seeing it matters more
than a narrowing you set an hour ago.

## Further down

Scroll, and the rest of the page is a row of tabs with the **Now** tab open: the tasks
due this week (only when there are any), and the **Briefing**: decisions still marked "proposed" and your open goals —
the two things that quietly stall if nobody looks at them.

One line sums up your agents — anything that works through an API key: how many there
are, how many were heard from this week, and how many have gone silent. Click it to see
each one. With no agents, it is not shown at all.

Beside them, **Live signals**: everything that has happened recently. A task finished,
a build reported back from your CI, a rule that fired. Every line links to the thing
it names; a line about something since deleted is plain text.

If you have a focus set, the whole page follows it — the feed, goals and decisions
too, not only the projects.

## Your projects

Every project is on its own tab, **Projects**, one row each with what is late and how
much is done, grouped by who owns them.
With many projects the groups start closed; click a heading to open it.

## Rearranging it

Each block on the Now tab is a widget you can hide or drag to the other column —
*Configure widgets* beside *New project* turns on editing. If you never use
goals, turn that block off and the page gets shorter. Nothing is lost — the Goals
page is still in the menu.

## The rail down the left

The menu is grouped by what you are doing, with a gap between groups:

- What is happening now: the Overview, the structure map, activity, analytics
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
