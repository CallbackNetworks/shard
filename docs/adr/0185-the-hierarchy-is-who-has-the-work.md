# ADR-0185: The Hierarchy page is who has the work, and what waits for what

## Status
Accepted

## Date
2026-12-24

## Context
The Hierarchy page drew one graph four ways (tree, sankey, territory, network), with drag
and zoom, a search box, four filters, a second mode for dependencies and six numbers in
boxes. It said nothing itself. The reader had to choose a style and find a box, and the
first style of the four showed containers as cards with no work in them at all.

Two of its numbers were also not the ones the rest of the app has. It counted a late subtask
next to its parent, and it left out what hung under a project's own containers. ADR-0183
gives one answer to both.

A page's picture answers that page's question, or there is no picture (ADR-0176). Two
questions belong here, and no other page answers either of them: who has the work, and which
task is holding up the others.

A prototype went through several rounds with three reviewers (somebody using it for real, an
art director, an interface designer). The owner approved it and the removal of the old
charts.

## Decision
**Two angles, one question each**, on the desk the Overview, Activity, Goals and Analytics
pages stand on. `?view=` holds which, and `?at=` what is picked out, so Back undoes a choice.

- **Where the work is.** One line is one unfinished task, on its way from the organization,
  through the persona, to the project it is in. What is thick is where the work is. A late
  one ends in orange and one with something failed in it in rose.
- **What waits for what.** Tasks tied by `depends_on`, first ones on the left. The sentence
  names the one that holds up the most and has nothing in its own way.

Pressing a name says that name's sentence and lights its lines. It does not leave the page:
the link that opens it is in the words.

**The rules that keep the picture and the sentence together:**

- The unit is ADR-0183's, from the same function, so this page and the Overview say the same
  total. A test holds the two together.
- `contains` and `owns` stay two things (ADR-0078). Both lead to a project, so both are
  drawn. One that is only owned is dashed, and offers **File it there**, which adds the
  `contains` edge and can be undone. Without it a project that somebody is responsible for
  would stand among those with no owner, which is not true. One that nobody has is filed from
  the same place, under whoever is chosen from a list.
- A project under two people is one row with two bundles. Its tasks are drawn from both and
  counted once, and the page says how many there are of those.
- A project inside a project comes after it, one step in.
- A goal keeps score and has nobody's work. It is a stop only while the app is focused on it.
- An archived project is left out unless it is inside one that is not.
- A task stays in a chain while the one before it is not done. One that failed is not done,
  so it still holds up what comes after, and says so.
- Failed is not finished either way: what is left when nothing is unfinished is not called
  done while something in it failed.

**What does not fit is counted, not cut.** With more projects than there is room for, the
quiet ones of a persona fold into "4 others" with their tasks still drawn, and open in place.
Chains past the height of the page are behind a button that says how many more are waiting,
and it goes on until the last of them has been shown.

**No room, no picture.** Below 866px of room, or with more than the height holds,
the same rows are a list with the lines down its side. The list reads in the same order.

**Nothing to draw, no picture.** One project, or none, or nothing unfinished is a sentence.

**The page is laid out by two pure functions** (`utils/whereLayout.js`, `utils/waitChains.js`)
from what `utils/whereWork.js` read, and the words from the same object (`words.js`). The
words are measured before anything is placed, so no line runs behind one.

## Consequences
- Gone from this page: the four styles, drag and zoom, search and filters, the six numbers,
  relations somebody defined themselves, and decisions as boxes. A decision is a count in its
  project's sentence, and the decisions page has the graph (ADR-0128). The explorer searches
  (ADR-0150).
- `TerritoryCanvas`, `MapInspector` and their model are deleted. `MapCanvas` and the layouts
  under `utils/structureMapLayout` stay with the share page, which is now their only user.
  It still draws the older kind of picture. ADR-0069 now describes that page.
- The page asks `GET /graph/map` for up to 5000 nodes and says so when there are more.
- Filing goes through the ordinary edge route, so rules, the log and webhooks see it.
- A cycle of `depends_on` is possible, because nothing on the server refuses one. The chain
  is cut where it closes, so the page still draws.
