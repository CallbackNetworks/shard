# The Overview

The home screen collects everything asking for your attention. The important thing
to know about it: **it is not a report you read and leave. Every number and every
line on it is a way to reach the thing it names.**

![The Overview](/guide/01-overview.png)

## The cards at the top

Four numbers about today: **Overdue**, **Failed**, **Due this week** and **Done
today**. Each one is a question, and clicking it answers the question with the
actual work rather than a chart.

![The Overview narrowed to overdue work](/guide/02-overview-overdue.png)

Click *Overdue* and the list below shrinks to exactly those tasks. The page says so
in a strip that also offers the way back out. The number and the list are worked
out by the same rule, so the list a card opens always has as many rows as the card
said.

That narrowing lives in the web address. So it survives a page reload, the browser's
Back button undoes it, and you can send the link to someone else and they will see
the same filtered view.

### What "overdue" means

Past its due date, and not finished and not failed. That is the definition
everywhere in the app — the Overview, Analytics, the emails, the API all use it. A
failed task is not late; it is failed, and it is counted under failed instead.

"Due this week" starts where overdue stops: due between now and seven days from now.
A task is one or the other, never both.

## Next up

The page opens on the **Now** tab, and the first thing on it is one ranked list of
the work that needs you. Every open task gets at most one reason to be there, checked
in this order:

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
task that has a reason; the line beside it says how many open tasks have none.
The "open tasks" link at the top right opens all of them.

Press **J** and **K** anywhere on the page to move through the rows, and Enter to
open one. Every row is an ordinary link, so you can also open it in a new tab.

Click any task and it opens **inside its project**, with that row scrolled to and
briefly highlighted. If a filter on the project page would have hidden it, the
filter relaxes — you asked to see that specific task, and seeing it matters more
than a narrowing you set an hour ago.

Under it sit the tasks due this week (only when there are any), and one line about
your agents — anything that works through an API key: how many there are, how many
were heard from this week, and how many have gone silent. Click the line to see each
one. With no agents, the line is not shown at all.

## The right-hand column

At the top, the **Briefing**: decisions still marked "proposed" and your open goals —
the two things that quietly stall if nobody looks at them.

Below it, **Live signals**: everything that has happened recently. A task finished,
a build reported back from your CI, a rule that fired. Every line links to the thing
it names; a line about something since deleted is plain text.

If you have a focus set, the whole page follows it — the feed, goals and decisions
too, not only the projects.

## Your projects

The grid of every project has its own tab, **Projects**, grouped by who owns them.
With many projects the groups start closed; click a heading to open it.

## Rearranging it

Each block on the Now tab is a widget you can hide or drag to the other column —
the gear button beside *New project* turns on editing. If you never use
goals, turn that block off and the page gets shorter. Nothing is lost — the Goals
page is still in the menu.

## The rail down the left

The menu is grouped by what you are doing:

| Group | What is in it |
|---|---|
| **Operate** | What is happening now: the Overview, the structure map, activity, analytics |
| **Think** | Goals, decisions, templates, the assistant |
| **Build** | Integrations, automation rules, delivery logs, API keys |
| **Data** | The raw graph: the data explorer and item types |
| **System** | Identities, this guide, settings |

Two things are deliberately **not** in the menu.

**Which project you want** is a choice, not a fixed destination — so it lives in the
palette (`G` then `P`) rather than as a permanent row per project.

**Identity focus** is one control with as many values as you have identities, so it
sits in its own slot above the menu rather than adding a row each time you make one.
The menu's height should not be a function of how much data you have put in.
