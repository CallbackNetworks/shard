# ADR-0196: Ask is on the top line of a share page, and a panel keeps its top

## Status
Accepted

## Date
2026-12-27

## Context
The reviewers of ADR-0195 found things on the share page that were older than that change
and were left for a pass of their own:

- **Ask was there twice on a phone.** A filled button floated at the bottom right of a
  phone and a tablet, over the ends of rows, while the bar of sections under the picture
  also ended in "Ask". On the single screen it was already a word on the top line.
- **A panel's edge cut the picture's words.** With a door open on the single screen, a
  project's name or a month could be drawn half under the panel.
- **The page did not follow the window.** The single screen was chosen from a breakpoint
  hook and the window's height, so a width change inside one breakpoint was missed, and a
  panel open on a window made narrower stayed, over a page that had become a column.
- **The keyboard left an open panel.** Tab went on to what was under it.
- **A folded row did not say it was closed** to a screen reader.

A prototype went through three rounds with the same three reviewers and the owner
approved it.

## Decision

### 1. Ask is the last word of the top line, at every width
`ShareChatWidget`'s launcher is text, placed at the top right of the page. On the single
screen and over an open panel it is fixed there; on the scrolling page it leaves with the
top, and the bar of sections carries Ask from there, pinned to the bar's right end in ink
(`.kt-share-nav button.is-action`). Nothing is fixed along the bottom of the page.

- The widget publishes how wide the word is (`--share-ask` on `.kt-share-page`), and the
  top line and a panel's Close make room from it. On a phone the count of questions asked
  is not shown beside the word: the line has no room for it.
- A touch screen gets a finger's worth of button round the word, the panel's Close and
  the box's own close (`pointer: coarse`, or a window up to 768 wide). The words do not
  move for it.
- When the names in the bar do not fit, Ask keeps its place, with ground of its own, and
  the name running under it fades out (`is-over`, measured by `ShareScrollNav`). ADR-0199
  replaces that: a bar too narrow for its names holds one, and opens the rest.
- Closing the box gives the keyboard back to whatever opened it.

### 2. A panel keeps a strip at its top
`.kt-share-peek-top` stays as the panel scrolls. Close is on it and Ask is over it, so no
row passes behind either word; a row going under the strip fades out. The strip and its
fade take the room the panel's top padding had, so what is in a panel starts where it did.

### 3. A word the panel's edge would cut is not drawn
`ShareView` measures how much of the picture an open panel stands over and hands it down
(`cover`: `ShareScene` → `useRidge` → `RidgeStage.setCover`). A month, the word for today
or a summit's name with any part within 60px of that edge is not drawn, and a summit's
mark goes with its name. It is judged where the picture rests, not where the pointer has
leant it, so a word does not come and go as the pointer moves. The land's lines still run
under the panel.

### 4. The page follows the window
`stage` is state, read again on every resize: at least 1100 wide and 740 tall. When the
single screen is left with a section's panel open, the panel closes and the page and the
keyboard go to that section in the column (`ShareSection` can be handed focus; it is never
a Tab stop). A project's sheet stays open in both layouts. The bar's highlight reads the
newest observation of a section, since two can arrive together when the layout changes.

### 5. The keyboard stays with what is open
While a panel is open, Tab goes round the panel's controls and Ask, and comes into the
panel from anywhere else. Escape leaves the nearest thing first: Ask's selection of part
of the page, then Ask, then a held row (ADR-0195), then the panel. A folded row in the
Structure list carries `aria-expanded="false"`, on the owner's Hierarchy page too.

## Consequences
- The guide's sentence about Ask being at the bottom on a phone is gone.
- A summit near the panel's edge is unnamed and unmarked while the panel is open. It is
  named again when the panel closes.
- On a window narrower than about 360, a section's name in the bar can be down to a
  letter or two before Ask. Left as it is: the names are also the page's headings.
- Not changed: the title sentence under the picture can run under the wide panel; Tab
  along the bar of sections scrolls the page to each stop; after Ask's selection mode is
  left with Escape the keyboard is on the page, not in Ask's input.
- Follows ADR-0195 and ADR-0157 (Ask docks, it is not in the flow).
