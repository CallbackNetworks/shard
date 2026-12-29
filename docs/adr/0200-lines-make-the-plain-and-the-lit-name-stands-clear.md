# ADR-0200: Lines make the plain, and the lit name stands clear of the hills

## Status
Accepted

## Date
2026-12-29

## Context
Two things about the picture on the Overview and on a share page.

**The lit name lay over lines.** The name of the chosen project was put at a fixed height
over its own summit. With a higher mountain behind it, that mountain's lines ran through the
name and the count, against ADR-0180's rule that no line stands behind words. The rule was
kept for a project's page and for scenes with no names, never for this name. It was reported
from a phone; of 14 projects, 5 had it on a desktop and at least 3 on a phone.

**The plain was empty.** ADR-0180 drew a slice only where the land rises, so a mountain
ended in a ragged edge and seemed to float over the time axis. The owner asked whether the
flat ground needed lines as well. Three ways were drawn: every slice, a few far apart, and
none. Every slice at the strength of a mountain's faintest line was a grey board; a few far
apart looked like ruled paper and competed with the axis. The owner liked the first for its
lines that make a surface, and asked for it fainter.

## Decision

### 1. The slices run on across the plain
In `mode: 'range'`, a slice is one line from the left edge to the right: flat, up over a
mountain, and flat again (`lay` in `scene/renderer.js`).

- **Fainter than any slope:** 0.08 on the dark, 0.13 in ink on paper. The time axis and the
  mountains lead.
- **One line with the slope.** The plain is drawn at the height where a slope's own line
  begins (0.027), not at zero, where every line stopped 2 to 3px below the one it became.
- **Lines, not a board.** Every second, third or later slice is drawn, so that two stand
  about 4px apart or more over the nearer half (`plainStep`). That number is worked out once per
  window size, from where the whole range is seen. Worked out from the moving camera it
  jumped between 29 and 38 lines during one trip between mountains.
- **No edges.** A line fades at both ends, into the distance, and before the menu. The time
  axis is the front edge, and no other line stands right behind it.
- **Even on an ordinary screen.** Seen straight on, the lines are laid on whole rows of
  pixels; between rows some came out twice as heavy as others.

A project's page and the bare scenes (Activity, Goals, login) keep an empty plain: there one
mountain is seen close, or words stand on that ground.

### 2. The lit name goes up until nothing is behind it
`chooseLabels` measures the skyline under the name: the land, every summit, and the plain's
far edge. The name keeps its place over its summit when that is clear, and otherwise goes up
over the skyline. A thin line ties a raised name to its summit.

- When the light moves to another mountain, the new name starts at its own height.
- A long name pushed aside by the edge of the picture keeps its count over the summit.
- Another project's name that has no room after its summit goes before it.

## Consequences
- `cutSlices` returns every slice; one with no `runs` is all flat ground.
- The other names now need clear sky over the plain too, so a low mountain in front shows a
  mark and no name until it is chosen.
- A name can change sides of its summit when another mountain is chosen.
- Drawing a frame takes about 1ms more script at 1440 wide, 1.5ms at 2560.
- Left: on a phone on its side (844x390) the picture is so low that a small name or a line
  of the plain runs behind the words of the header, as names did before.
