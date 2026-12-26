# ADR-0192: A phone keeps its buttons along the top

## Status
Accepted

## Date
2026-12-26

## Context
The assistant's button was fixed in the bottom right corner at every width. On a desktop
that corner is margin. On a phone the page is as wide as the screen, so the button stood
over the last column of whatever was being read: the "6 of 12" of a project row, the
"Open now" column of the Analytics table, the "Delivered" of a delivery. The page left
room under its last row (`--kt-bottom-gutter`), so the end of a list was clear; everything
passing through that corner on the way there was not.

ADR-0174 met the same thing with the tour button, which sat in the bottom left corner over
the first column, and moved it to the top right beside the bell: that corner is already a
row of fixed buttons with its own ground under it (`.mobile-top-band`), and pages already
start below it.

## Decision
At 768px and narrower the assistant's button is in that top row, between the tour and the
bell: the same 34px square, border and ground as its neighbours, 8px apart. Wider than
that it stays where it was.

- The button's position and look moved from an inline style to `.kt-assistant-fab` in
  `global.css`. An inline style cannot be changed by a media query, which is also why the
  bell never moved to the `right: 52px` its phone rule asked for and the tour button sat
  four pixels above it. That rule is gone and the three now share one line.
- Nothing is fixed along the bottom of a phone any more, so its `--kt-bottom-gutter` is
  24px instead of 72px, and the Hierarchy page's undo bar runs the full width there.
- The button keeps its place while the panel is open, drawn pressed the way the bell is,
  and closes what it opened. On a desktop the panel stands in the button's corner, so
  there it is hidden while open, as before.
- The open panel runs edge to edge under the top row. It had a 12px margin, and the page
  showed through beside it.

## Consequences
- A list on a phone can be read to its last column at any point of the scroll.
- The assistant is at the top of a phone and at the bottom of a desktop. The tour button
  already differs the same way between the two, and each is where that screen has room.
- A phone's top row holds four buttons (menu, tour, assistant, bell). The tour's left edge
  moved by two pixels, so what pages reserve for the row did not change. A fifth button
  would not fit at 320px.
- `e2e/tests/mobile.spec.ts` checks that the three are on one line and do not overlap.

## Found on the way
On a phone narrower than about 375px the Overview's sentence ("Nothing late, 14 failed")
was printed over the Tasks tab: the two share a line and the line is too short for both.
At 380px and narrower the sentence now stands under the tabs. On a screen that is also
short (680px and less) the land is small and its name stands higher, so the two lines
close up, and when a focus is named the sentence gives its place to the way out of the
focus, as it already does on the other tabs of a phone.
