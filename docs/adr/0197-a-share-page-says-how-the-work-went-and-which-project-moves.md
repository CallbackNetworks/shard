# ADR-0197: A share page says how the work went and which project moves

## Status
Accepted

## Date
2026-12-28

## Context
The Analytics section of a share page had three charts left from before the redesign:

- **Status flow**, thirty days of tasks stacked by status. It showed the mix changing and
  answered no question a visitor has: whether the work is getting done.
- **Timeline**, a ridge a project in indigo, a colour that stands for nothing here. Rows
  ran into each other, names were cut, each week was averaged with its neighbours, and a
  phone was shown 13 weeks where a desktop had 26. The faint lines under each ridge were
  decoration.
- **Activity**, a year of days. Its two newest cells pulsed without end, its month names ran
  into each other on a phone, and its total stood on the screen twice, with other numbers at
  other widths.

The owner asked for the old faults to be mended and left the replacement of the first two
open, then asked for one thing back: the old timeline drew how often a project was updated
as a line, and its faint lines should stand for what really happened each day. The prototype
went through five rounds with three reviewers (somebody sent a link, an art director, an
interface designer) before the owner approved it.

## Decision

### 1. Unfinished work: the owner's own first answer
`SharePile` draws the picture the owner's Analytics page opens with (`Pile`, ADR-0184): how
much was left unfinished over 26 weeks and, under it, what came in and what left. One line
says what came in, was finished and failed over four weeks, or in the week being read. The
server works it out (`work_history.pile_of`, the sum `read` gives a project) and puts it on
the share payload as `analytics.pile`. `status_trend` is gone from that payload; the
analytics API still has it.

### 2. Updates by project: a line made of its days
`ProjectWeeks` gives each project a row, the one updated last first, with how long ago that
was. It is there only with more than one project; past nine, eight are shown and a button
opens the rest. All rows are on one scale and every week stands under the same week of the
picture above, at every width.

A row (`WeekLayers`) is a line through what each week really had. Under it lie the days of
that week that had updates, stacked, each as thick as what it brought: many even layers are
a week worked through, an empty hill is everything on one day.

- Only days with updates are stacked, by their order and not by weekday. By weekday, two
  neighbouring weeks of one update each on different days had a line between them that stood
  for nothing.
- A week with anything in it is drawn at least 2.5px high, however busy another project is,
  and its days share that height. The words say the number.
- A week without updates is the ground line and nothing else, so a quiet project looks quiet.
- `softLayers` (`utils/softLine.js`) draws stacked soft lines that never cross on the way
  from one point to the next.

### 3. Reading a week
Both pictures are read by pointing, tapping or the arrow keys (`useSlide`, shared with the
owner's page). A reading lets go on a press anywhere else and on Escape, wherever the
keyboard is; a finger or a mouse never gave the picture the keyboard to lose. Only a second
Escape closes the panel. A row says how many updates the week had and over how many days.

### 4. Updates by day
The strip of days comes last and is called what it is. Nothing in it moves, month names keep
clear of each other, it is drawn at its own width, and it says the same numbers at every
width. The scale of ink reaches to four updates at least, so a page that never had more than
one a day is not drawn as busy.

### 5. An alarm is not an update
An automatic escalation (`task.sla_escalated`) no longer counts as an update on a share page.
It is written because nobody touched the task, and counting it said a project that had stood
still for a week was updated today. Visits were already left out.

## Consequences
- `StatusFlow`, `TerrainChart` and their tests are removed, and so is `recent_updates` on a
  shared task, which cost a query per project for a map that no longer exists.
- On the owner's Analytics page too: a press elsewhere or Escape lets go of a week, and the
  number beside a point keeps clear of the line.
- With more than about ten updates in one project's busiest week the day layers of a slower
  project close into a band on an ordinary screen. Heights and words stay right.
- A single empty week between two active ones touches the ground without a visible gap.
- Left as they were: tapping a day in the strip on a phone shows nothing; the burndown and
  velocity charts keep their old look.
- Follows ADR-0184 (the pile), ADR-0195 and ADR-0196 (the share page).
