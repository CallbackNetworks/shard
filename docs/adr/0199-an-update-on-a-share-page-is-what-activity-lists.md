# ADR-0199: An update on a share page is what Activity lists

## Status
Accepted

## Date
2026-12-28

## Context
Three small things were left when the share page was redone (ADR-0196, ADR-0197, ADR-0198).

- **The counts and Activity disagreed.** "Updates by project" and the strip of days counted
  lines of the activity log: tasks later deleted or moved away, edits of a title, and days in
  UTC. Activity names work still on the link, by the reader's days. On the test data a row
  said "3 days ago" of a project whose last change in Activity was 20 days old, and the strip
  differed from the list on most days.
- **A day could not be read on a phone.** The strip read a day off only under a mouse. A tap
  showed the number below the drawing for less than a tenth of a second.
- **A name in the bar of sections was cut.** In English at 320 wide "Activity" was one letter
  and a fade.

The prototype went through three reviewers (somebody sent a link, an art director, an
interface designer), the last of them three times, before the owner approved it.

## Decision

### 1. One list of news, a task once a day
`share_changes.read` makes one list: what each of the reader's days made of each task still on
the link. A day says a task once, by where it was left. Activity lists the first 80 of it
(`newest`), and the strip and the rows count all of it (`per_day`). Neither can name a day the
other does not.

- An update is therefore a task that was finished, failed, started, put back, new, or
  commented on where the page shows comments. A new title or date is not one.
- The fold used to be the page's (`utils/shareChanges.js`), after the server had cut the list
  at 80 changes: one restless task could use them all up. It is now done before the cut.
- When the list was cut, its end says "Earlier changes are not listed." (Since ADR-0201 it
  fetches them.)

### 2. The server counts in the reader's days
The page sends the name of its time zone (`?tz=Asia/Taipei`) and each change comes back with
its `day`. The page groups by that and never works it out again, so the two agree even where
the server does not know the name and counts in UTC.

- Browsers still use old names (`Asia/Calcutta`, `Asia/Saigon`, `Europe/Kiev`) that the
  image's own zone files do not hold, so the backend depends on `tzdata`.
- A name nobody knows, or one longer than 64 characters, is UTC and never an error.
  `ZoneInfo` follows every slash in a name, and enough of them ended in a `RecursionError`.

### 3. The strip of days is read like the other pictures
It goes through `useSlide`, which learned columns: left and right a week, up and down a day.
The sentence above it sums it up, or says the day being read ("Nov 24: 4 updates.").

- It keeps the day and not its place, since how many weeks are drawn goes with the width:
  turning a phone changed the day before.
- A day is at least 15px tall, so a finger finds its row on a phone.

### 4. A section's name is never cut
Where the names do not all fit beside Ask, the bar holds the one being read as a button, and
that opens the rest. The names stay in the page, hidden, to be measured. English needs this up
to about 480 wide with every section there, Chinese below about 310.

- The list closes on a choice, Escape, a press elsewhere, the keyboard leaving it, and on
  scrolling on, except while the keyboard is in it: on a very short screen the browser itself
  scrolls the page as Tab goes down the list.
- Choosing a section takes the keyboard there. A bar that changes shape keeps the keyboard.

## Consequences
- `_NOT_WORK` in `routers/share.py`, `analytics_admin.heatmap_by_project` and the
  `exclude_actions` parameter are removed. The owner's own heatmap still counts log lines, so
  the two no longer give the same numbers.
- Every load of a share page reads the whole history of the tasks on it, three columns of it.
  5,000 tasks with 40,000 log lines took 0.55 s; the test data, 108 tasks, took about as long
  as before.
- The pile's "Since Nov 30: 6 came in, 9 finished" was left out of this at first: it counted
  28 times 24 hours back from the moment it was read, so part of Nov 30 was missing from it and
  Activity listed one more of each. Its weeks are now seven of the reader's whole days, the
  last one ending today, and the sentence names the first day counted (`week_ends` and
  `recent_from` in `work_history.py`). The Analytics page, both doors and MCP read the same
  sum, so they count this way too; a door that is not told a `tz_offset` counts days in UTC.
- What still sets the pile apart from Activity is on purpose: it counts top-level tasks, a
  project's own size (ADR-0068), and a task once, by when it was last finished. Activity also
  names subtasks, and a task again on another day. A task written down and finished on one day
  is one that came in and one finished here, and stands only under Done there.
- A day in the strip leads to its rows in Activity. A day that is pressed, or reached with the
  keyboard, stays read and offers "See this day in Activity" under the strip; a mouse passing
  over reads and offers nothing, or the button would go as the mouse went for it. A day
  older than the list is fetched first (ADR-0201).
- At 400% zoom a picture and its sentence are taller than the room there is, and the sentence
  used to go under the bar. While a place is read off a picture (`data-reading`) its sentence
  stays in sight under the bar, or under the strip of the side panel.
- Replaces the fading name (`is-over`) of ADR-0196, section 5 of ADR-0197 and the fold of
  ADR-0198.
