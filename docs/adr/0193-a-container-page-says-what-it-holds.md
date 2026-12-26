# ADR-0193: A container's page says what it holds and how that stands

## Status
Accepted

## Date
2026-12-26

## Context
`/c/{id}` is the page of every container that is not a project: an organization, an
identity, a goal, a custom level. It was the last page still in the look ADR-0177 replaced.

- On an identity it opened with the share form, a screen tall, and what the identity holds
  began below the fold.
- The containers one level down were a grid of cards with a coloured type badge and a
  progress bar. A bar says how much is done and nothing about what is wrong, and the page
  had no word anywhere for late or failed work.
- Under them stood a filter box and a Table / Board switch whether or not anything was
  filed there, over "No tasks in this container yet". In practice a container holds
  containers, so that was what most of these pages showed.
- The table offered a status and a priority select on every row, and dropped the change
  without a word for a task that is in no project, which is the only kind of task that is
  filed in a container and nowhere else.
- The count beside the title read "74 tasks (74 in sub-containers)".

## Decision
The page answers one question: what does this hold, and how does it stand.

- **One sentence under the name**, from the server's rollup of the whole subtree
  (ADR-0065): late in orange, failed in rose, how much is in progress, done of total. The
  same sentence a project opens with (ADR-0176), without a picture: this is a page for
  getting somewhere, not a scene (ADR-0177).
- **The containers inside are rows**, in the columns of the Overview's Projects tab: name,
  kind, done of total, late, failed. A number that is zero is not drawn. The column heads
  are for the eye, so each number carries its word, clipped where the head is in sight and
  shown on a phone, where there are no columns. `ChildContainersPanel` is the one
  component, so a project's page lists what is under it the same way.
- **`GET /nodes/{id}/subtree` says how each level stands**: `late`, `failed` and
  `in_progress` on the node and on each child, counted as units of work (ADR-0183,
  `work_units.read`), on both doors. The page could not have counted them itself: it holds
  the tasks filed here, not the ones under the containers it lists.
- **Tasks filed here directly** are listed only when there are any, most pressing first,
  in the Overview's task rows: what is under a task is said on its row, and a row whose
  words come from a late subtask shows that subtask's date. A row opens its task. The
  board is the other view and writes a task as the node it is, in a project or not. The
  table is gone.
- **Share and Relations are asked for**, from the top right as on a project, one at a time.
  Their panels lose the monospace link fields, the periwinkle icons and the letter-spaced
  heads they had: one typeface, and no colour that is not late or failed.
- **Nothing is said twice.** An empty container says so once and offers Relations. With one
  container inside and nothing filed here, its row is all there is to say and there is no
  sentence: one that repeated the row would say each number twice, and one that kept only
  "2 in progress" read as nothing being wrong above a row with four failed.

## Amended the same day
The page and its rows printed a type's stored label, so a Chinese page read "Organization",
"Identity" and "Project". The Hierarchy page already named the four kinds the product
ships in the reader's language, an identity as a persona. `utils/kindName.js` is that
naming, and all three read it; a user-defined type still goes by the label its owner gave
it. A project's sentence says "in containers inside" where it said "in sub-containers",
the word the list under it uses.

## Found on the way
- "Due in 3 days" stood beside a date four days off. `reasonLabel`, the board and the
  project list each divided elapsed milliseconds by a day, so four days less an hour was
  three. So did the Hierarchy page's waits (`utils/whereWork.js`) and the share page
  (`ShareWork.jsx`). `calendarDays` and `daysLate` in `utils/overdue.js` count days on the
  calendar, and all five read them, so a task is the same number of days late wherever it
  is read.
- On the Overview's Tasks tab a task due in January could read "2 days late" beside its
  own date, because the words came from a subtask. The row now shows the date the words
  are read off.

## Consequences
- A status can no longer be changed from a list row on this page. The board changes it,
  and the row is one click from the task. In exchange the change is never dropped.
- Priority, labels and cycle are not columns here any more; they are on the task.
- The rollup reads the subtree's tasks once more per level to count units. A container
  with fifty children costs fifty-one such reads; the page that asks is opened by a
  person, and nothing polls it.
- Children are listed in the server's order, not sorted by trouble, and not paged.
- The board still lays a subtask out as a card of its own ("Part of ..."), as it does on a
  project, because a card is what is dragged. Its column counts are cards, so they can add
  up to more than the sentence's total, which counts units of work.
- A row whose words come from a subtask shows the subtask's date, so the parent's own due
  date is not on the row; it is on the task.
- `containerView.count`, `.view.table`, `.emptyHint`, `.relations` and
  `containers.children`, `.tasksDone`, `.nestedNote`, `.emptyButNested` are removed.

## Alternatives considered
- **Count late and failed in the browser from the listed tasks.** They are not the tasks
  of the containers below, and a second place that counts is how two pages come to
  disagree (ADR-0068).
- **Keep the table for inline edits.** Its edits failed silently for exactly the tasks
  this page exists to show.
- **Keep the sentence when one row says it all, with only what the row lacks.** Tried, and
  read as "nothing wrong" by the first reader who saw it.
