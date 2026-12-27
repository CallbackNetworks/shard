# ADR-0195: A share page stands on the owner's land and reads like the Hierarchy page

## Status
Accepted

## Date
2026-12-27

## Context
Two things on a share page were not what the owner sees.

**The mountain.** Where a project's mountain stands is worked out in the browser from every
active project (`planLand`, ADR-0176): the time axis starts at the oldest work waiting
anywhere, and the row a project is given is its place among all of them. A project's own
page keeps that place and shows one mountain (`only`). A share page is handed one project,
or one person's, so it worked the range out again from what it held. The same project had
one shape on its own page and another on the link sent to somebody else, and the page used
a look of its own to put a single mountain in the middle.

**The Structure section.** It was the last user of the old structure map: a treemap of
"parcels" with several projects, and a zoomable canvas in three layouts for one. ADR-0185
replaced that map on the owner's side because it said nothing by itself. The share page
kept it, with the canvas, four layout modules, a viewport hook and their stylesheet living
on for that one use.

A prototype went through three rounds with three reviewers (somebody reading a link they
were sent, an art director, an interface designer). The owner approved it and the removal
of the old map.

## Decision

### 1. The server says where each mountain stands
`services/land.py` is the server's copy of `planLand`'s placing. `land.read` places every
active project, and whatever else the link shows (a shared container that is no project),
and `GET /share/node/{token}` carries the answer:

- `land` on the payload: `basis` (`due` or `added`) and `start`, the beginning of the axis.
- `land` on each project: `z`, its row among all of them (null when nothing of it is
  waiting), and `anchors`, the moments its open work is anchored to under that basis.

The browser finishes the sum with its own today (`terrain.landFrom`): which anchors have
come, and where each falls on the axis. A link opened three days later has its own late
without asking again. Nothing about the projects that are not shared is sent beyond what
the shared project's own place implies: one date, and one number between 0.2 and 5.8.

The two copies are held together by mirrored case tables, `tests/test_land.py` and
`scene/__tests__/terrain.test.js`. A second set of cases on the browser side draws every
part of a range through `landFrom` and compares it with the whole range.

The share scene draws with the range's own look. The look that centred a single mountain
is gone.

### 2. The Structure section is the Hierarchy page's two questions
`components/share/ShareStructure.jsx` reads the payload through the owner's readers
(`readWork`, `readWaits`, ADR-0185) and draws their lists (`WhereList`, `WaitsList`): where
the unfinished work is, and what waits for what. One sentence is over the rows, from the
owner's `words.js`.

- An angle is offered only when there is something to draw for it. One project has no
  "where": its page has said that at the top. With neither angle there is no Structure
  section and no door to it.
- A visitor has nowhere to go from a row. Picking one lights what it touches and changes
  the sentence; picking it again, the link under the sentence, or Escape lets go. Escape
  closes the panel only when nothing is held.
- Under the sentence one line says what a line is, and what an orange end is when one is
  on the page. A stop says "unfinished" beside its number, because a visitor has not seen
  the picture the owner's page explains it with.
- The words keep the most room they have needed, so the rows do not move under a finger
  as the sentence changes.
- The list stands in a panel here, so a row asks the panel, not the window, whether its
  numbers fit at its end (`.panel` in `Structure.module.css`, a container query).

`buildShareSlice` hands the readers the `{nodes, edges}` shape they take. A person's link
files every project under that person with `contains`: the payload does not say by which
relation they hold it, and a visitor can file nothing, so no project is drawn as waiting
to be filed.

### 3. The old map is removed
`ShareMap`, `ShareTreemap`, `ShareStructureMap`, `structure/MapCanvas`,
`utils/structureMapLayout/`, `utils/containerTree.js`, `utils/graphStructure.js`,
`utils/structureMap.js`, `utils/squarify.js`, `hooks/useMapViewport.js`, their tests, the
`.kt-map-*` rules and four keyframes in `global.css`, and the strings under
`share.structure.*`, `share.treemap.*`, `share.map.*` (except `share.map.timeline`) and
`structure.*`.

## Consequences
- A single shared project's mountain is smaller than it was and stands where it stands on
  the owner's page, which is rarely the middle. A project with nothing late is flat ground
  when the range is raised by late work, as on its own page.
- A phone sees less of the range than a long mountain covers. A link to one project
  stands back until all of its mountain is in (`RidgeStage.whole`), as the project's own
  page does, and today with it when today is near. A month's name gives way to the word
  for today where the two would touch. A link to several keeps the Overview's view, around the one picked out.
- `land.read` runs on every read of a share payload: for 18 projects, 70 small queries and
  about 50 ms on SQLite. The page asks again every half minute.
- The share assistant is fed the payload as it is (ADR-0098), so it now reads `land` too:
  per project, one number and dates it already had on the tasks.
- A payload cached from before this change has no `land`. `landFrom` then draws flat ground
  over a ninety-day axis until the next read.
- What a decision replaces or governs is no longer drawn in the Structure section. It is
  in the Decisions section, on the owner's own log (ADR-0178).
- A share page cannot show a project as only owned, or offer to file it. That is the
  owner's page.
- Replaces the Structure section of ADR-0157, and the map of ADR-0165 with it. ADR-0069's
  container forest has no user left and is removed.
- Two tests that passed only at some hours of the day were fixed in the same pass
  (`ShareWork.test.jsx`, `StructureMap.test.jsx`): their dates are now set at noon.
