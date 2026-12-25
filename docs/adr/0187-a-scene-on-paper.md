# ADR-0187: A scene on paper

## Status
Accepted

## Date
2026-12-25

## Context
The pages with a picture (ADR-0176) were written for the dark: each scene stylesheet carried
its own ink and ground, and said so ("lit for the dark in both themes"). In the light theme
the rest of the app went to paper and these pages stayed black, so choosing light gave a
white rail beside a dark Overview, a dark Hierarchy, a dark Analytics.

A prototype put them on paper and went to three reviewers (somebody using it in daylight, an
art director, an interface reviewer measuring contrast). The owner approved it, and said in
the same breath that the faces of the mountain were too solid in both themes.

## Decision
**A scene has two palettes and one stylesheet.** Every colour a scene uses is written as
`var(--sc-name, <the dark value>)`. Nothing defines `--sc-*` in the dark theme, so the dark
scene is exactly what its file says, value for value. `[data-theme="light"]` defines the
whole set once, in `global.css`. SVG drawn from script (`RidgeStage`, the charts) names the
same variables in its attributes.

**The land is the same land, in ink.** `renderer.js` asks the canvas for `--sc-paper`; with
it, the ground is the page's own flat `#fafafa`, lines are ink, and a line's strength is
lifted (`0.14 + 0.86·a^0.6`) because ink on white reads weaker than light on black at the same
alpha. The shape, the slices and the camera do not change. A change of theme is a resize:
the scene's box moves with the rail.

**The mountain is lines, in both themes.** A face used to take a light of its own, fading
down from its line. Fainter, fading sooner and following the line were each tried and each
still read as a stack of boards or curtains, because a face has the shape of a whole slice.
A face now only hides what stands behind it; depth is the lines' spacing and strength.
Without a face under it, a line that dropped in and out of the faintest level became a row
of dashes on the slopes facing away, so where the land stands its line is always drawn, at
the faintest level if no brighter.

**Boards are paper slabs.** On white a translucent panel has no edge, so on paper a board,
the running order and the bar along the bottom carry a hairline (`--sc-rule`); in the dark
the same property is transparent.

**A list is read on bare paper.** The Activity log and its eight-week chart keep the land behind its rows in the
dark, where it is dim under bright words. On paper that is grey ink under black words, so
there the land is not drawn behind them (`--sc-behind-list`).

**The share page stays dark** (ADR-0178: a visitor has no theme setting). `.kt-share-page`
resets every `--sc-*` to `initial`, so its scene and its panels fall back to the dark values
whatever the browser's stored theme is.

## Consequences
- A new scene colour must be written with its `--sc-*` and given a paper value, or it will
  be a dark-theme colour on white. `--sc-hi` / `--sc-lo` are the "light on the ground" and
  "the ground" triplets for `rgba()`.
- Orange still means late and rose failed; on paper they are `#b4480a` and `#be123c`, both
  above 4.5:1 on white.
- `--kt-faint` went from `#71777e` to `#686e75` in the light theme: it was 4.33:1 on the
  page ground.
- The guide's pictures are still taken in the dark theme.
- Not done: the selected rail row is quieter on paper than in the dark, and the public
  share page has no paper version.
