# ADR-0197: A share page says how the work went and which project moves

## Status
Accepted

## Date
2026-12-28

## Context
The Analytics section of a share page had three charts left from before the redesign:

- **Status flow**, thirty days of tasks stacked by status. It showed the mix changing and
  answered no question a visitor has: whether the work is getting done.
- **Timeline**, a ridge a project in the colour of whoever shared the page, which stands
  for nothing here. Rows ran into each other, names were cut, each week was averaged with its neighbours, and a
  phone was shown 13 weeks where a desktop had 26. The faint lines under each ridge were
  decoration.
- **Activity**, a year of days. Its newest cells pulsed without end, its month names ran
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
much was left unfinished over up to 26 weeks and, under it, what came in and what left. One line
says what came in, was finished and failed over four weeks, or in the week being read. The
server works it out (`work_history.pile_of`, the sum `read` gives a project) and puts it on
the share payload as `analytics.pile`. `status_trend` is gone from that payload; the
analytics API still has it.

### 2. Updates by project: hills made of days
`ProjectWeeks` gives a row to each project updated in the weeks shown, the one updated last
first, with how long ago that was. It is there only when two or more have one; past nine,
eight are shown and a button opens the rest. All rows are on one scale. They cover the weeks
the picture above covers, which starts where the work does, and take the same width, so every
week stands under the same week of it.

A row (`DayHills`, its sums in `utils/dayHills.js`) stands on one ground line. An update is a
small hill on its own day, updates close together pile up, and where there are none only the
ground is left: when a project was busy, had a gap or stopped is seen without reading.

- The height is how often it was updated around that day, in updates a week. It counts the days
  near by, less the further they are, so a top stands higher than its week's number would; the
  words say the number.
- A hill has a narrow top and long sides. A round bell looked like a wave, and a point a day
  joined by straight lines looked broken.
- The lines inside build it up a weekday at a time. Many of them are work on many days; a hill
  without any is work that fell on one. Where two run too near each other one
  fades out (`presence`).
- Lines are thin, brighter where they climb and dimmer where they fall, as on the mountains.
- An update a week is 2px high, and a row is as tall as it needs, 20px at the least. The busiest
  week of all is 30px high at the least and 60px at the most, and then the rest give way. A first
  update adds up to 1.5px, so a quiet project beside a very busy one does not look stopped.

It is drawn on a canvas, since a line changes its shade along the way.

This replaces the first version, a smooth line through each week's number with the days stacked
under it. The owner found it a cartoon, and one busy project pressed all the others flat. Two
others were tried and turned down: bars a day, and seven slices set back in depth like the
mountains, which covered the empty weeks with lines and no longer said how often.

### 3. Reading a week
Both pictures are read by pointing, tapping or the arrow keys (`useSlide`, shared with the
owner's page). A reading lets go on a press anywhere else and on Escape, wherever the
keyboard is; a finger or a mouse never gave the picture the keyboard to lose. Only a second
Escape closes the panel. A row says how many updates
the week had and over how many days. A square marks its highest top, or its busiest day where it
only leads up to a hill of the week beside it (`markOf`). A week without any says 0 and has none.

### 4. Updates by day
The strip of days comes after the two pictures and is called what it is. Nothing in it moves, month names keep
clear of each other, it is drawn at its own width, and it says the same numbers at every
width. The scale of ink reaches to four updates at least, so a page that never had more than
one a day is not drawn as busy.

### 5. An alarm is not an update
An automatic escalation (`task.sla_escalated`) no longer counts as an update on a share page.
It is written because nobody touched the task, and counting it said a project that had stood
still for a week was updated today. Visits were already left out. Since ADR-0199 an update is
what Activity lists, which holds neither.

## Consequences
- `StatusFlow`, `TerrainChart` and their tests are removed, and so is `recent_updates` on a
  shared task, which cost a query per project for a map that no longer exists.
- On the owner's Analytics page too: a press elsewhere or Escape lets go of a week, and the
  number over a point is moved up, by 48px at most, to keep clear of the line.
- A project last updated before the weeks shown has no row. The Structure section still
  names it while anything on the link is unfinished.
- The Activity section still lists escalations: it lists events, not updates, so its newest
  line can be later than a row's "3 days ago".
- Beside a project with a hundred updates a week, one with a few is a low line with nothing inside.
- The rows on one scale are not quite in proportion: what the first update adds makes low hills a
  little higher than their share.
- A single empty week between two active ones may not reach the ground.
- Left as they were: tapping a day in the strip on a phone shows nothing (ADR-0199); the
  burndown and velocity charts keep their old look (ADR-0198).
- Follows ADR-0184 (the pile), ADR-0195 and ADR-0196 (the share page).
